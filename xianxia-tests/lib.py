# -*- coding: utf-8 -*-
"""修仙版（雨夜仙）验收脚本共用库。

和武侠那套 `rainblade-tests/` 是两套，互不干扰：
  · 武侠那 528 条断言是给武侠包背书的 —— 一行都不许改，也不拿来跑修仙包；
  · 这里这套是修仙包自己的验收：冒烟（A）/ 规则层一致性对照（B）/ 布局尺寸（C）。

红线（和题材改造那条线一样）：
  · 只读状态 + 走真实输入通道（摇杆 / 触摸 / 键盘），不靠改内部字段造假；
  · `rainblade-tests/**` 一个字节都不动；
  · 修仙包只改表现层 → 规则层（sim）输出必须和武侠包逐位一致（B 组就是干这个的）。

跑法（等机器信号再跑，别和别的浏览器任务并行）：
    python xianxia-tests/t_x1_smoke.py
    python xianxia-tests/t_x2_parity.py
    python xianxia-tests/t_x3_layout.py
    pwsh -File xianxia-tests/run_x.ps1            # 三个一起跑
"""
import asyncio
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

from playwright.async_api import async_playwright

WS = os.path.dirname(os.path.abspath(__file__))
WORKSPACE = r'C:/Users/ciphoo/.minimax/sessions/mvs_cb677d36984b4efbb11b9a3d9edc6e18/workspace'
REPO = os.path.join(WORKSPACE, 'xianxia-work')
SRC = os.path.join(REPO, 'source')
DIST = os.path.join(SRC, 'dist', 'index.html')
ROOM_SERVER = os.path.join(SRC, 'server', 'room-server.mjs')
ESBUILD_MAIN = os.path.join(SRC, 'node_modules', 'esbuild', 'lib', 'main.js')
SHOTS = os.path.join(WS, 'shots')
WORK = os.path.join(WS, '.work')
for _d in (SHOTS, WORK):
    os.makedirs(_d, exist_ok=True)

# 固定种子：两个包用同一个种子起跑，Math.random 的整条流才会一模一样
SEED = 20261222
# 武侠基线：题材改造之前的最后一个提交（暗金属皮肤那版）
BASE_COMMIT = '6c8ae00'

# 软件渲染（无 GPU 的机器上也能跑）
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
R707 = 0.7071067811865476

RESULTS = []


# ============================================================
# 输出 / 断言
# ============================================================
def log(*a):
    print(*a, flush=True)


def jd(o):
    return json.dumps(o, ensure_ascii=False)


def check(name, ok, detail=''):
    RESULTS.append((name, bool(ok)))
    log(('PASS  ' if ok else 'FAIL  ') + name + (('  |  ' + str(detail)) if detail else ''))
    return bool(ok)


def summary(title):
    n = len(RESULTS)
    ok = sum(1 for _, v in RESULTS if v)
    log('\n==== %s：%d / %d 通过 ====' % (title, ok, n))
    for name, v in RESULTS:
        if not v:
            log('  未通过：' + name)
    return ok == n


def read_js(name):
    with open(os.path.join(WS, name), 'r', encoding='utf-8') as f:
        return f.read()


# ============================================================
# 静态服务：把 dist 目录挂到本地 http（file:// 下 localStorage / WebSocket 都不可靠）
# ============================================================
class _QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        # 没有 favicon 就让浏览器去请求 /favicon.ico → 404 → console.error，
        # 「全程无页面报错」这条断言会被噪声顶掉。这里直接回一个空的 200。
        if self.path.split('?')[0] == '/favicon.ico':
            self.send_response(200)
            self.send_header('Content-Type', 'image/x-icon')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        super().do_GET()


class StaticServer:
    """把一个目录挂到 127.0.0.1 的随机端口上。"""

    def __init__(self, root):
        self.root = os.path.abspath(root)
        self.httpd = None
        self.thread = None
        self.port = None

    def start(self):
        handler = lambda *a, **kw: _QuietHandler(*a, directory=self.root, **kw)
        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        log('  [http] %s -> http://127.0.0.1:%d/' % (self.root, self.port))
        return 'http://127.0.0.1:%d/' % self.port

    def stop(self):
        if self.httpd:
            self.httpd.shutdown()
            self.httpd.server_close()
            self.httpd = None


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    p = s.getsockname()[1]
    s.close()
    return p


# ============================================================
# 武侠基线构建：从 git 里取出 6c8ae00 单独构建一份 dist（不动工作副本）
# ============================================================
def build_baseline(commit=BASE_COMMIT):
    """返回基线 dist/index.html 的路径（没有就现构建一份）。"""
    dest = os.path.join(WORK, 'baseline-' + commit[:7])
    html = os.path.join(dest, 'tree', 'source', 'dist', 'index.html')
    if os.path.exists(html):
        return html
    log('  [baseline] 构建 %s ...' % commit)
    tree = os.path.join(dest, 'tree')
    if os.path.isdir(tree):
        shutil.rmtree(tree)
    os.makedirs(dest, exist_ok=True)
    zpath = os.path.join(dest, 'base.zip')
    if os.path.exists(zpath):
        os.remove(zpath)
    subprocess.run(['git', '-C', REPO, 'archive', '--format=zip', '--output=' + zpath, commit], check=True)
    with zipfile.ZipFile(zpath) as z:
        z.extractall(tree)
    # 基线的 build.mjs 里 esbuild 是按包名 import 的；临时目录没有 node_modules，
    # 所以把 import 改成绝对路径，并给 esbuild 补一条 nodePaths（three 等依赖从
    # 工作副本那个只读 node_modules 里解析）。只动临时目录里的构建脚本，基线源码一个字不动。
    bm = os.path.join(tree, 'source', 'build.mjs')
    with open(bm, 'r', encoding='utf-8') as f:
        txt = f.read()
    real = os.path.realpath(ESBUILD_MAIN).replace('\\', '/')
    nm = os.path.realpath(os.path.join(SRC, 'node_modules')).replace('\\', '/')
    txt = txt.replace("from 'esbuild'", "from '%s'" % ('file:///' + real))
    if 'nodePaths' not in txt:
        txt = txt.replace('bundle: true,', 'bundle: true, nodePaths: [%s],' % json.dumps(nm), 1)
    with open(bm, 'w', encoding='utf-8', newline='') as f:
        f.write(txt)
    subprocess.run(['node', 'build.mjs'], cwd=os.path.join(tree, 'source'), check=True)
    if not os.path.exists(html):
        raise RuntimeError('baseline build failed: ' + html)
    log('  [baseline] %s -> %d 字节' % (html, os.path.getsize(html)))
    return html


# ============================================================
# 联机房服（本地起一份，--data 指到临时目录，不碰仓库里的 data）
# ============================================================
class RoomServer:
    def __init__(self, port=None, data=None):
        self.port = port or free_port()
        self.data = data or tempfile.mkdtemp(prefix='xmp-')
        self.proc = None

    def start(self):
        self.proc = subprocess.Popen(
            ['node', ROOM_SERVER, '--port', str(self.port), '--host', '127.0.0.1', '--data', self.data],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        url = 'http://127.0.0.1:%d/health' % self.port
        for _ in range(60):
            time.sleep(0.25)
            if self.proc.poll() is not None:
                raise RuntimeError('room server exited: %s' % self.proc.returncode)
            try:
                import urllib.request
                with urllib.request.urlopen(url, timeout=1) as r:
                    if r.status == 200:
                        log('  [room] %s 活着' % url)
                        return self
            except Exception:
                pass
        raise RuntimeError('room server not up: ' + url)

    @property
    def base(self):
        return 'http://127.0.0.1:%d/' % self.port

    @property
    def ws(self):
        return 'ws://127.0.0.1:%d/ws' % self.port

    def stop(self):
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except Exception:
                self.proc.kill()
            self.proc = None
        shutil.rmtree(self.data, ignore_errors=True)


# ============================================================
# 页面 / 浏览器
# ============================================================
def seed_script(seed=SEED):
    """页面脚本之前把 Math.random 换成固定种子的 PRNG（mulberry32）。

    两个包用同一个种子 → 随机数流一模一样 → 固定脚本跑出来的规则层输出才能逐位比对。

    额外暴露 window.__rnd：
      · n     —— 已消耗的随机数个数（诊断用：看两边在哪一步开始错位）
      · reset()—— 把流和计数器归零。**开局前必须调一次**：两个包在页面初始化阶段
        消耗的随机数次数不一样（表现层的噪声纹理、灯光初始化的抖动值等），
        不归零的话 startRaid 里取布局种子的那一下落在流的不同位置上。
    """
    return ("(()=>{let a=%d>>>0;const base=()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);"
            "t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};"
            "const R=window.__rnd={n:0,seed:%d,reset(){a=R.seed>>>0;R.n=0;}};"
            "Math.random=function(){R.n++;return base();};})()" % (seed, seed))


async def launch():
    p = await async_playwright().start()
    try:
        b = await p.chromium.launch(channel='msedge', args=ARGS)
    except Exception as e:
        log('  msedge 启动失败，改用内置 chromium：', str(e)[:160])
        b = await p.chromium.launch(args=ARGS)
    return p, b


class Session:
    def __init__(self, pg, ctx, mobile=False, cdp=None):
        self.pg, self.ctx, self.mobile, self.cdp = pg, ctx, mobile, cdp
        self.errs = []

    async def ev(self, js, arg=None):
        return await self.pg.evaluate(js) if arg is None else await self.pg.evaluate(js, arg)

    async def sim(self, sec, step=1 / 60):
        return await self.pg.evaluate('__G.sim(%s,%s)' % (sec, step))

    async def dom(self, sel):
        return await self.pg.evaluate("""(sel)=>{const el=document.querySelector(sel);if(!el)return null;
            const r=el.getBoundingClientRect();const cs=getComputedStyle(el);
            return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,
              vis:cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>0&&r.height>0,
              fs:parseFloat(cs.fontSize),txt:(el.textContent||'').trim().slice(0,160),cls:el.className,
              sw:el.scrollWidth,cw:el.clientWidth,sh:el.scrollHeight,ch:el.clientHeight,
              bg:cs.backgroundImage,color:cs.color};}""", sel)

    async def dom_all(self, sel):
        return await self.pg.evaluate("""(sel)=>[...document.querySelectorAll(sel)].map(el=>{
            const r=el.getBoundingClientRect();const cs=getComputedStyle(el);
            return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,
              vis:cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>0&&r.height>0,
              fs:parseFloat(cs.fontSize),txt:(el.textContent||'').trim().slice(0,60),id:el.id,cls:el.className};})""", sel)

    async def style_of(self, sel, prop):
        return await self.pg.evaluate("([sel,prop])=>{const el=document.querySelector(sel);return el?getComputedStyle(el)[prop]:null}", [sel, prop])

    # ---------- 触摸 ----------
    async def touch(self, kind, pts):
        await self.cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': pts})

    async def center(self, sel):
        b = await self.pg.locator(sel).bounding_box()
        if not b:
            return None
        return (b['x'] + b['width'] / 2, b['y'] + b['height'] / 2, b['width'], b['height'])

    async def tap_sel(self, sel, ms=40):
        c = await self.center(sel)
        if not c:
            raise RuntimeError('no element ' + sel)
        await self.tap_xy(c[0], c[1], ms)

    async def tap_xy(self, x, y, ms=40):
        await self.touch('touchStart', [{'x': x, 'y': y, 'id': 9}])
        await self.pg.wait_for_timeout(ms)
        await self.touch('touchEnd', [])
        await self.pg.wait_for_timeout(80)

    async def close(self):
        try:
            await self.ctx.close()
        except Exception:
            pass


async def wait_g(pg, timeout=45000):
    """等页面把 __G 挂出来（10MB 的包在软件渲染下解析要好几秒）。"""
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            ok = await pg.evaluate('typeof window.__G !== "undefined" && !!__G.game')
        except Exception:
            ok = False
        if ok:
            return True
        await pg.wait_for_timeout(200)
    return False


async def open_page(b, url, w=1280, h=720, mobile=False, dpr=1, init=None, wait=2500, bot=True):
    kw = dict(viewport={'width': w, 'height': h})
    if mobile:
        kw.update(has_touch=True, is_mobile=True, device_scale_factor=dpr)
    else:
        kw.update(device_scale_factor=dpr)
    ctx = await b.new_context(**kw)
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)[:400]))
    pg.on('console', lambda m: errs.append('console.' + m.type + ': ' + m.text[:300]) if m.type == 'error' else None)
    if init:
        await pg.add_init_script(init)
    await pg.goto(url, timeout=90000)
    await pg.wait_for_timeout(wait)
    cdp = await ctx.new_cdp_session(pg) if mobile else None
    s = Session(pg, ctx, mobile, cdp)
    s.errs = errs
    if not await wait_g(pg):
        raise RuntimeError('page did not boot: ' + '; '.join(errs[:3]))
    if bot:
        await s.ev(read_js('bot.js'))
    return s


async def to_camp(s, click=True):
    """标题页 → 营地。"""
    if click and not s.mobile:
        await s.pg.mouse.click(s.pg.viewport_size['width'] // 2, s.pg.viewport_size['height'] // 2)
        await s.pg.wait_for_timeout(400)
    else:
        await s.ev('__G.ui.on.start()')
        await s.pg.wait_for_timeout(300)
    await s.ev('__G.pause(true)')
    await s.pg.wait_for_timeout(200)


async def to_raid(s, diff='chuang'):
    """营地 → 开局。"""
    await s.ev('__G.ui.on.go(%s)' % json.dumps(diff))
    await s.pg.wait_for_timeout(250)
    await s.ev('__G.pause(true)')
    return await s.ev('({state:__G.game.state,open:__G.game.world.openId,x:__G.game.hero.x,z:__G.game.hero.z})')


def rects_overlap(a, b):
    return a['x'] < b['right'] and a['right'] > b['x'] and a['y'] < b['bottom'] and b['bottom'] > a['y']


if __name__ == '__main__':
    log('xianxia-tests 共用库自检：')
    log('  工作副本   ', REPO)
    log('  修仙 dist  ', DIST, os.path.getsize(DIST) if os.path.exists(DIST) else '(没构建)')
    log('  房服       ', ROOM_SERVER, os.path.exists(ROOM_SERVER))
    log('  esbuild    ', ESBUILD_MAIN, os.path.exists(ESBUILD_MAIN))
