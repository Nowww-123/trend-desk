#!/bin/zsh
set -eu
cd -- "${0:A:h}"
path=(/opt/homebrew/bin /usr/local/bin $path)
if ! command -v node >/dev/null; then
  print '请先安装 Node.js 22 或 24，再重新双击启动。'
  exit 1
fi
if [[ ! -d node_modules/cheerio ]]; then
  print '首次启动需要联网安装依赖。'
  npm ci --ignore-scripts --no-audit --no-fund
fi
if [[ "${1:-}" == '--team' ]]; then
  if curl --noproxy '*' --silent --fail --max-time 2 http://127.0.0.1:4319/ >/dev/null; then
    open http://127.0.0.1:4319/
    exit 0
  fi
  if [[ ! -f team.mjs ]]; then
    print '缺少团队服务，请重新解压完整工作台。'
    exit 1
  fi
  export TREND_OPEN=1
  exec node team.mjs
else
  export TREND_HOST=127.0.0.1 TREND_PORT=4317
  unset TREND_PASSWORD
  if curl --noproxy '*' --silent --fail --max-time 2 http://127.0.0.1:4317/api/feed >/dev/null; then
    open http://127.0.0.1:4317/
    exit 0
  fi
fi
print '保持此窗口开启即可自动同步。按 Control+C 停止此进程。'
export TREND_OPEN=1
exec node server.mjs
