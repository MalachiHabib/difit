#!/usr/bin/env bash
# Installs the Node and pnpm that mise.toml pins, and the dependencies. Doing it all at once, next
# to the checkout on its RAM disk, takes about 3s. mise-action and an install on disk took 11s.
set -euo pipefail

version_of() { sed -n "s/^$1 = \"\(.*\)\"/\1/p" mise.toml; }
tools=$RUNNER_WORKSPACE/tools
mkdir -p "$tools/node" "$tools/pnpm"

install_node() {
  local url sum file
  url=https://nodejs.org/dist/latest-v$(version_of node).x
  read -r sum file < <(curl -fsSL "$url/SHASUMS256.txt" | grep 'linux-x64.tar.gz$')
  curl -fsSL "$url/$file" -o "$tools/$file"
  echo "$sum  $tools/$file" | sha256sum --check --quiet
  tar xzf "$tools/$file" --strip-components=1 -C "$tools/node"
}

install_node &
node=$!

curl -fsSL "https://github.com/pnpm/pnpm/releases/download/v$(version_of pnpm)/pnpm-linux-x64.tar.gz" |
  tar xz -C "$tools/pnpm"
"$tools/pnpm/pnpm" install --frozen-lockfile --store-dir "$RUNNER_WORKSPACE/store"

wait "$node"
printf '%s\n' "$tools/node/bin" "$tools/pnpm" >>"$GITHUB_PATH"
