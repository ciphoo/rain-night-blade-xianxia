#!/usr/bin/env bash
# 雨夜刀 · 联机服务端 · 一键部署（在目标服务器上跑）
#
#   bash deploy.sh /opt/rain-night-blade
#
# 只做四件事：放代码、装 systemd、开服务、验健康。
# 不碰 nginx（域名和证书要按你的实际情况改 deploy/nginx.conf）。
set -euo pipefail

DIR="${1:-/opt/rain-night-blade}"
PORT="${PORT:-8787}"

echo "==> 检查 node"
command -v node >/dev/null 2>&1 || { echo "没装 node。先装：curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && apt-get install -y nodejs"; exit 1; }
node -v

echo "==> 放到 $DIR"
mkdir -p "$DIR"
# 假定当前目录就是仓库根
cp -r source "$DIR/"
echo "   同步完成"

echo "==> 装 systemd 服务"
cp "$DIR/source/server/deploy/rainblade-room.service" /etc/systemd/system/
sed -i "s#WorkingDirectory=.*#WorkingDirectory=$DIR/source#" /etc/systemd/system/rainblade-room.service
sed -i "s#ExecStart=.*#ExecStart=$(command -v node) server/room-server.mjs --port $PORT --host 0.0.0.0#" /etc/systemd/system/rainblade-room.service
systemctl daemon-reload
systemctl enable --now rainblade-room
sleep 2
systemctl --no-pager --lines=8 status rainblade-room || true

echo "==> 健康检查"
curl -fsS "http://127.0.0.1:$PORT/health" && echo || { echo "健康检查没过，看日志：journalctl -u rainblade-room -n 50"; exit 1; }

cat <<EOF

搞定。服务端在本机 $PORT 端口跑着。

接下来二选一：
  A) 直连（先用着，不配域名）：ws://<服务器IP>:$PORT/ws
     记得在腾讯云安全组放行 $PORT 端口。
  B) 挂域名：改 deploy/nginx.conf 里的 server_name 与证书路径，然后
     sudo cp $DIR/source/server/deploy/nginx.conf /etc/nginx/conf.d/rainblade.conf
     sudo nginx -t && sudo systemctl reload nginx

客户端连法：试玩站地址后面加 ?mp=1&room=随便一个房号&ws=wss://你的域名/ws
EOF
