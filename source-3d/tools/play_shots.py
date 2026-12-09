import asyncio, sys, json, os, base64, time, io, re
from playwright.async_api import async_playwright
from PIL import Image
URL='file:///workspace/output/rainblade3d/dist/index.html'
OUT='/workspace/output/rainblade3d/shots'
BOT=open('/workspace/output/rainblade3d/tools/bot.js').read()
os.makedirs(OUT, exist_ok=True)
PARTS=re.compile(r'__G\.sim\(([0-9.]+)\)')
ADV='(add) => { for (const a of document.getAnimations()) { try { a.currentTime = (a.currentTime || 0) + add * 1000; } catch (e) {} a.pause(); } }'
# CSS 动画/过渡按「模拟时间」推进：模拟比真实时间快得多，直接等真实时间会让诗句、横幅、名牌停在错误的位置。
# 做法：把 __G.sim(x) 拆成 0.1 秒的小段，每段之后把页面里所有动画往前拨同样的时间。
async def run_code(pg, code):
    pos=0
    for m in PARTS.finditer(code):
        pre=code[pos:m.start()]
        if pre.strip(): await pg.evaluate(pre)
        x=float(m.group(1)); n=max(1, round(x/0.1)); d=x/n
        for _ in range(n):
            await pg.evaluate('__G.sim(%f)'%d); await pg.evaluate(ADV, d)
        pos=m.end()
    tail=code[pos:]
    if tail.strip(): await pg.evaluate(tail)
async def main():
    jobs=json.loads(sys.argv[1])
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        for j in jobs:
            pg=await b.new_page(viewport={'width':j['w'],'height':j['h']})
            errs=[]
            pg.on('pageerror',lambda e:errs.append(str(e)[:300]))
            pg.on('console',lambda m:errs.append('console:'+m.text[:300]) if m.type=='error' else None)
            await pg.goto(URL); await pg.wait_for_timeout(1200)
            await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(%d,false); __G.pause(true)'%j.get('q',2))
            await pg.evaluate(ADV, 0)
            for code in j.get('setup',[]): await run_code(pg, code)
            if 'bot' in j:
                await pg.evaluate('('+BOT+')('+json.dumps(j['bot'])+')'); await pg.evaluate(ADV, float(j['bot'].get('sec', 0)))
            for code in j.get('after',[]): await run_code(pg, code)
            t0=time.time()
            d=await pg.evaluate('__G.snap()')
            canvas=Image.open(io.BytesIO(base64.b64decode(d.split(',',1)[1]))).convert('RGBA')
            await pg.evaluate("document.getElementById('c').style.visibility='hidden';document.documentElement.style.background='transparent';document.body.style.background='transparent'")
            ui=Image.open(io.BytesIO(await pg.screenshot(omit_background=True))).convert('RGBA')
            if ui.size!=canvas.size: ui=ui.resize(canvas.size)
            out=Image.alpha_composite(canvas,ui).convert('RGB')
            out.save(OUT+'/'+j['n']+'.jpg',quality=90)
            info=await pg.evaluate('JSON.stringify({state:__G.game.state,act:__G.game.act,wave:__G.game.wave,en:__G.game.enemies.filter(e=>!e.dead).length,hp:__G.game.hero.hp,calls:__G.gfx.renderer.info.render.calls,tris:__G.gfx.renderer.info.render.triangles})')
            print(j['n'],'snap',round(time.time()-t0,1),'s',info,'errs',errs[:2],repr(await pg.evaluate('window.__err||""'))[:200])
            await pg.close()
        await b.close()
asyncio.run(main())
