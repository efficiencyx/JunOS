#!/usr/bin/env bash
# rebuilds webapp/vendor/three-<ver>/three.min.js from the npm package.
# npm stopped shipping min builds, so esbuild bundles core + module
# + GLTFLoader into one file. needs node/npx and the network.
set -euo pipefail
VER="${1:-0.187.0}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/webapp/vendor/three-$VER"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

(cd "$TMP" && npm pack "three@$VER" --silent >/dev/null && tar xzf "three-$VER.tgz")
mkdir -p "$OUT"
printf '%s\n' "export * from 'three';" "export { GLTFLoader } from './package/examples/jsm/loaders/GLTFLoader.js';" > "$TMP/entry.js"
npx --yes esbuild@0.28.2 "$TMP/entry.js" --alias:three="$TMP/package/build/three.module.js" --bundle --format=esm --minify \
  --legal-comments=inline --target=es2020 --log-level=warning --outfile="$OUT/three.min.js"
cp "$TMP/package/LICENSE" "$OUT/LICENSE"
echo "three $VER -> $OUT/three.min.js ($(wc -c < "$OUT/three.min.js") bytes)"
