#!/bin/zsh
cd "$(dirname "$0")"
for runtime in "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node" "/Applications/ChatGPT.app/Contents/Resources/node" "/opt/homebrew/bin/node" "/usr/local/bin/node" "$(command -v node)"; do
 if [[ -x "$runtime" ]] && "$runtime" -e 'process.exit(Number(process.versions.node.split(".")[0])>=24?0:1)'; then
  exec "$runtime" --no-warnings server.mjs "$@"
 fi
done
echo "需要 Node.js 24 或更新版本。"
read -k1
