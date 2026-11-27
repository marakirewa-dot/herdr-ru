#!/bin/sh
set -eu
umask 077

if [ "$(uname -s)" != Linux ] || [ "$(uname -m)" != x86_64 ]; then
  echo "The Herdr ZCode installer supports Linux x86_64." >&2
  exit 1
fi

files=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
runtime="$HOME/.local/share/herdr-zcode"
cache="$HOME/.cache/herdr-zcode"
node_dist=node-v24.14.0-linux-x64
pnpm_version=10.33.2
revision=a4b4445141eb7d3b3e99eada9292775383bfc44e
source="$runtime/ZCode-$revision"
cli="$source/apps/zcode-cli/packages/cli/dist/zcode.cjs"
mkdir -p "$runtime" "$cache" "$HOME/.local/bin"

download() {
  curl -fsSL --connect-timeout 15 --max-time 600 --retry 1 "$1" -o "$2.part"
  mv -f "$2.part" "$2"
}

if [ ! -x "$runtime/$node_dist/bin/node" ]; then
  node_origin=https://nodejs.org/dist/v24.14.0
  download "$node_origin/SHASUMS256.txt" "$cache/node-checksums.txt"
  download "$node_origin/$node_dist.tar.xz" "$cache/$node_dist.tar.xz"
  (
    cd "$cache"
    awk -v name="$node_dist.tar.xz" '$2 == name { print }' node-checksums.txt > node-check.txt
    test -s node-check.txt
    sha256sum -c node-check.txt
    tar -xJf "$node_dist.tar.xz" -C "$runtime"
  )
fi
export PATH="$runtime/$node_dist/bin:$runtime/pnpm/node_modules/.bin:$PATH"

if [ ! -f "$cli" ] || [ ! -x "$source/node_modules/.bin/tsx" ]; then
  if [ ! -x "$runtime/pnpm/node_modules/.bin/pnpm" ]; then
    npm install --prefix "$runtime/pnpm" "pnpm@$pnpm_version" --ignore-scripts --no-audit --no-fund
  fi
  if [ ! -f "$source/package.json" ]; then
    archive="$cache/ZCode-$revision.tar.gz"
    if [ ! -f "$archive" ]; then
      download "https://codeload.github.com/zai-org/ZCode/tar.gz/$revision" "$archive"
    fi
    tar -xzf "$archive" -C "$runtime"
  fi
  (
    cd "$source"
    ELECTRON_SKIP_BINARY_DOWNLOAD=1 pnpm --filter zcode --filter '@zcode/cli...' --filter '@zcode/server...' \
      install --frozen-lockfile --reporter append-only --network-concurrency=12
    pnpm --filter '@zcode/cli...' --workspace-concurrency=2 run build
  )
fi

node "$cli" --version
for file in herdr-model.ts herdr-quota.ts herdr-terminal.ts; do
  install -m 600 "$files/$file" "$source/$file"
done
ln -sfn "$source" "$runtime/current"
install -m 700 "$files/herdr-zcode" "$HOME/.local/bin/herdr-zcode"
"$HOME/.local/bin/herdr-zcode" configure-model
