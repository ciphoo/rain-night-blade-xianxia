import asyncio, sys, json, base64, io, os, time
from playwright.async_api import async_playwright
from PIL import Image
ROOT = '/workspace/output/rainblade25d'
URL = 'file://' + ROOT + '/dist/index.html'
OUT = ROOT + '/shots'
os.makedirs(OUT, exist_ok=True)
W = int(sys.argv[1]) if len(sys.argv) > 1 else 1280
H = int(sys.argv[2]) if len(sys.argv) > 2 else 720
TAG = sys.argv[3] if len(sys.argv) > 3 else ''
ONLY = sys.argv[4].split(',') if len(sys.argv) > 4 and sys.argv[4] else None
TOUCH = len(sys.argv) > 5 and sys.argv[5] == 'touch'
SPOTS = [
  ('bamboo', 0, 31.5), ('bamboo2', -3, 20), ('temple', -17.5, 20.5), ('hunter', 13, 22.5),
  ('village', -1, 5), ('ruin', -13, -7), ('house', -6.5, 3), ('gate', 0, -7.5),
  ('court', 0, -17), ('boss', 0, -23.5), ('vault', 14.5, -26.2), ('secret', -15, -29.5),
  ('east', 29.5, 13), ('west', -29.5, -7)
]
async def shot(pg, name):
    d = await pg.evaluate('__G.snap()')
    im = Image.open(io.BytesIO(base64.b64decode(d.split(',', 1)[1]))).convert('RGBA')
    await pg.evaluate("(()=>{const c=document.getElementById('c');c.style.visibility='hidden';document.documentElement.style.background='transparent';document.body.style.background='transparent';})()")
    png = await pg.screenshot(omit_background=True)
    await pg.evaluate("(()=>{const c=document.getElementById('c');c.style.visibility='';document.documentElement.style.background='';document.body.style.background='';})()")
    ui = Image.open(io.BytesIO(png)).convert('RGBA')
    if ui.size != im.size: ui = ui.resize(im.size)
    im.alpha_composite(ui)
    f = OUT + '/' + name + TAG + '.jpg'
    im.convert('RGB').save(f, quality=88)
    print('shot', name, flush=True)
def want(n):
    return ONLY is None or n in ONLY
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': W, 'height': H})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:400]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:400]) if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(0,false); __G.pause(true)')
        await pg.evaluate("document.getAnimations().forEach(a=>{a.pause();a.currentTime=600})")
        if want('title'): await shot(pg, 'title')
        await pg.evaluate('__G.game.toCamp(); __G.sim(1)')
        if want('camp'): await shot(pg, 'camp')
        await pg.evaluate("__G.game.startRaid('chuang'); __G.sim(0.4)")
        if TOUCH: await pg.evaluate('__G.ui.input.touch = true; __G.ui.showRaid(); __G.sim(0.1)')
        await pg.evaluate("document.getAnimations().forEach(a=>{a.pause();a.currentTime=700})")
        if want('start'): await shot(pg, 'start')
        for name, x, z in SPOTS:
            if not want(name): continue
            await pg.evaluate("(()=>{const g=__G.game,h=g.hero;h.x=%s;h.z=%s;h.vx=h.vz=0;g.raidT=0;g.cam.follow(h.x,h.z,0,true);})()" % (x, z))
            await pg.evaluate('__G.sim(0.25)')
            await shot(pg, name)
        # 察觉（?）与警觉（!）
        if want('sus'):
            await pg.evaluate("(()=>{const g=__G.game,h=g.hero;h.x=-1;h.z=14;g.raidT=9;g.cam.follow(h.x,h.z,0,true);const e=g.enemies[5];e.x=h.x+3;e.z=h.z-7;e.yaw=Math.atan2(h.x-e.x,h.z-e.z);e.see=0.6;e.state='sus';e.mark='?';e.stateT=0;__G.sim(0.3);})()")
            await shot(pg, 'sus')
        if want('alert'):
            await pg.evaluate("(()=>{const g=__G.game,h=g.hero;h.x=-1;h.z=14;g.raidT=9;g.cam.follow(h.x,h.z,0,true);const e=g.enemies[5];e.x=h.x+4;e.z=h.z-7;e.yaw=Math.atan2(h.x-e.x,h.z-e.z);e.see=1.2;__G.sim(0.6);})()")
            await shot(pg, 'alert')
        if want('atk'):
            await pg.evaluate("(()=>{const g=__G.game,h=g.hero;h.x=-1;h.z=14;g.raidT=9;g.cam.follow(h.x,h.z,0,true);const e=g.enemies[5];e.x=h.x+1.6;e.z=h.z-1.2;e.state='hurt';e.stateT=0;e.hp=e.maxHp=999;h.yaw=Math.atan2(e.x-h.x,e.z-h.z);g.heroAttack();__G.sim(0.16);})()")
            await shot(pg, 'atk')
        if want('bag'):
            await pg.evaluate('__G.ui.toggleBag(); __G.sim(0.1)')
            await shot(pg, 'bag')
            await pg.evaluate('__G.ui.toggleBag(); __G.sim(0.1)')
        if want('out'):
            await pg.evaluate("(()=>{const g=__G.game;g.stat.value=1280;g.stat.kills=3;g.stat.looted=6;g._end(true,'east');__G.sim(2.2);})()")
            await pg.evaluate("document.getAnimations().forEach(a=>{a.pause();a.currentTime=900})")
            await shot(pg, 'out')
        if want('dead'):
            await pg.evaluate("(()=>{const g=__G.game;g.startRaid('chuang');__G.sim(0.3);g._hurtHero(999,0,0);__G.sim(3.2);})()")
            await shot(pg, 'dead')
        print('err', window_err := await pg.evaluate('window.__err'))
        print('errs', errs[:6])
        await b.close()
asyncio.run(main())