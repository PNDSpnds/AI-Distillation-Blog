#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 没有找到 Node.js，请先安装 Node.js 20.19+ 或 22.12+：https://nodejs.org/"
  exit 1
fi

node -e "const [maj, min] = process.versions.node.split('.').map(Number); if (maj < 20 || (maj === 20 && min < 19)) { console.error('[错误] Node.js 版本过低，需要 20.19+ 或 22.12+'); process.exit(1) }"

if [ ! -f .env ] && [ -f .env.example ]; then
  cp .env.example .env
  echo "[提示] 已按模板生成 .env，首次启动会自动生成后台密码。"
fi

install_deps() {
  local dir="$1"
  if [ -f "$dir/package-lock.json" ]; then
    (cd "$dir" && npm ci)
  else
    (cd "$dir" && npm install)
  fi
}

if [ ! -d server/node_modules ]; then
  echo "[依赖] 安装后端依赖，只需一次..."
  install_deps server
fi

needs_build=0
if [ ! -f web/dist/index.html ]; then
  needs_build=1
elif [ -n "$(find web/src web/index.html web/vite.config.ts web/package.json -newer web/dist/index.html -print -quit 2>/dev/null || true)" ]; then
  needs_build=1
fi

if [ "$needs_build" -eq 1 ]; then
  if [ ! -d web/node_modules ]; then
    echo "[依赖] 安装前端依赖，只需一次..."
    install_deps web
  fi
  echo "[构建] 前端产物不是最新，正在构建..."
  (cd web && npm run build)
fi

exec node server/index.js
