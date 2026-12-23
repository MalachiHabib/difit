#!/usr/bin/env bash
set -euo pipefail
tools=$RUNNER_WORKSPACE/tools
mkdir -p "$tools/node" "$tools/pnpm"
major=$(sed -n 's/^node = "\(.*\)"/\1/p' mise.toml)
pnpm=$(sed -n 's/^pnpm = "\(.*\)"/\1/p' mise.toml)
get_node() {
  local dist=https://nodejs.org/dist/latest-v$major.x sums file
  sums=$(curl -fsSL "$dist/SHASUMS256.txt" | grep 'linux-x64.tar.gz$')
  file=${sums##* }
  curl -fsSL "$dist/$file" -o "$tools/$file"
  (cd "$tools" && sha256sum --check --quiet <<<"$sums")
  tar xzf "$tools/$file" --strip-components=1 -C "$tools/node"
}
get_pnpm() {
  curl -fsSL "https://github.com/pnpm/pnpm/releases/download/v$pnpm/pnpm-linux-x64.tar.gz" | tar xz -C "$tools/pnpm"
}
get_node & node_job=$!
get_pnpm
wait $node_job
printf '%s\n' "$tools/node/bin" "$tools/pnpm" >>"$GITHUB_PATH"
export PATH=$tools/node/bin:$tools/pnpm:$PATH
pnpm install --frozen-lockfile --store-dir "$RUNNER_WORKSPACE/store"
