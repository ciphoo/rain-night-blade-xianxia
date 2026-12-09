#!/bin/sh
# 把本仓库推到 GitHub：建仓（用 GitHub API）+ 提交 + 推送。
# 用法：TOKEN=ghp_xxx sh tools/publish_github.sh [仓库名] [public|private]
set -e
REPO_NAME="${1:-rainblade-25d}"
VIS="${2:-public}"
[ -n "$TOKEN" ] || { echo '缺少 TOKEN 环境变量'; exit 1; }
API=https://api.github.com
ME=$(curl -s -H "Authorization: token $TOKEN" "$API/user")
LOGIN=$(printf '%s' "$ME" | sed -n 's/.*"login":"\([^"]*\)".*/\1/p')
[ -n "$LOGIN" ] || { echo "拿不到 GitHub 用户名：$ME"; exit 1; }
PRIVATE=false
[ "$VIS" = private ] && PRIVATE=true
echo ">> 账号 $LOGIN，建仓 $REPO_NAME（$VIS）"
CODE=$(curl -s -o /tmp/repo.json -w '%{http_code}' -X POST -H "Authorization: token $TOKEN" \
  -d "{\"name\":\"$REPO_NAME\",\"private\":$PRIVATE,\"description\":\"雨夜刀 · 2.5D 斜 45° 等轴 + 搜打撤原型\",\"auto_init\":false}" \
  "$API/user/repos")
if [ "$CODE" != 201 ] && [ "$CODE" != 422 ]; then echo "建仓失败 ($CODE)：$(cat /tmp/repo.json)"; exit 1; fi
git config user.name "$LOGIN"
git config user.email "$LOGIN@users.noreply.github.com"
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$LOGIN/$REPO_NAME.git"
git push -u "https://x-access-token:$TOKEN@github.com/$LOGIN/$REPO_NAME.git" main
echo ">> 完成：https://github.com/$LOGIN/$REPO_NAME"
