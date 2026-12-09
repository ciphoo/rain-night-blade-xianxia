import sys, json, asyncio, subprocess, time, base64, os
from playwright.async_api import async_playwright
ROOT='/workspace/output/rainblade3d'
async def main():
    q=sys.argv[1]; out=sys.argv[2]
    srv=subprocess.Popen(['python3','-m','http.server','8765','--directory',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    time.sleep(1.0)
    try:
        async with async_playwright() as p:
            b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
            pg=await b.new_page(viewport={'width':1600,'height':900})
            errs=[]
            pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('http://127.0.0.1:8765/tools/view_glb.html?'+q)
            await pg.wait_for_function('window.__done===true', timeout=180000)
            data=await pg.evaluate('window.__data')
            bones=await pg.evaluate('window.__bones')
            open(out,'wb').write(base64.b64decode(data.split(',',1)[1]))
            print('saved',out,'bones',len(bones))
            if '--bones' in sys.argv: print(json.dumps(bones))
            if errs: print('ERRS',errs[:5])
            await b.close()
    finally:
        srv.terminate()
asyncio.run(main())
