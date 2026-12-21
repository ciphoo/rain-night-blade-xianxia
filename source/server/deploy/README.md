# 雨夜刀 · 联机副本服务端 · 部署包（零依赖）

## 这是什么

`server/room-server.mjs` 是**联机副本的权威服务端**：客户端只发「意图」（往哪走、是不是在按斩），
服务端算战斗结果、算掉落、算警戒、算撤离，再把快照广播给所有人。

- 零 npm 依赖：只用 Node 内置模块（`http` / `crypto` / `net`），WebSocket 协议自己实现（`server/ws.mjs`）
- 不需要构建：`source/src/sim/*.js` 就是游戏本体用的同一份逻辑，服务端直接 import
- 内存态：一个进程里管所有房间；房主就是第一个进来的人

## 跑起来（最小步骤）

```bash
# 1. 把仓库传到服务器（scp / git clone 都行）
# 2. 起服务
cd rain-night-blade/source
node server/room-server.mjs --port 8787 --host 0.0.0.0
# 3. 验证
curl http://127.0.0.1:8787/health
#    -> {"ok":true,"proto":1,"tickHz":15,"rooms":[]}
```

## 常驻（systemd）

```bash
sudo cp deploy/rainblade-room.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now rainblade-room
sudo systemctl status rainblade-room
```

## 用 Nginx 挂域名（WebSocket 需要 Upgrade 头）

```nginx
server {
    listen 443 ssl http2;
    server_name play.example.com;

    ssl_certificate     /etc/letsencrypt/live/play.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/play.example.com/privkey.pem;

    # 联机服务端（WebSocket）
    location /ws {
        proxy_pass http://127.0.0.1:8787;
        proxy_http_version 1.1;
        proxy_set_header Upgrade    $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host       $host;
        proxy_read_timeout 300s;
    }

    # 健康检查
    location = /health { proxy_pass http://127.0.0.1:8787/health; }
}
```

如果域名托管在 Cloudflare：DNS 里把 `play` 设成 **DNS only（灰云）**，别开代理，
否则 Cloudflare 的代理层会掐断长连接；证书用 Cloudflare Origin Certificate 或 Let's Encrypt 都行。

## 客户端怎么连

游戏本体加 `?mp=1` 就进联机模式：

```
https://你的试玩站/index.html?mp=1&room=abc&ws=wss://play.example.com/ws
```

| 参数 | 作用 | 默认 |
|---|---|---|
| `mp` | 有这个参数就进联机模式 | 无 |
| `room` | 房号，两个人填一样就在一局 | `rain` |
| `name` | 显示名 | 随机 |
| `ws` | 服务端地址 | `ws://当前域名:8787/ws` |

服务端默认 `PORT=8787`、`HOST=0.0.0.0`（环境变量或 `--port` / `--host` 覆盖）。

## 协议（一句话版）

```
上行  {"t":"in","mx":0.3,"mz":0.9,"ax":0,"az":0,"atk":true,"atkPress":1,
       "dash":0,"ult":0,"search":0,"heal":0,"use":0,"seq":42}
      {"t":"start"}     房主开局
      {"t":"ping"}
下行  {"k":"s", ...}   每 tick（15Hz）的房间快照
      {"k":"welcome","id":"pxxxx"}   连上了
      {"k":"err","why":"..."}
```

「斩」用**按压次数**（`atkPress`）传而不是布尔量，网络抖动也不会漏掉按压；
其余一次性动作（闪 / 绝 / 搜 / 药 / 用）同理。

## 自测

```bash
cd source
node server/test-room.mjs     # 房间内核自测（不开浏览器）
node server/test-ws.mjs       # 真起服务端 + 两个客户端连进来
```

## 已知的坑

- `node` 必须 ≥ 18（用到内置 `fetch` / `WebSocket` 客户端仅测试用）
- 房间状态存在内存里：**重启服务端，正在打的局会断**。要做重连续玩，得把房间状态落盘
- 目前是「PVE 合作副本」。PVP 竞技场还没做：要做的话得加延迟补偿 + 客户端预测 + 回滚
