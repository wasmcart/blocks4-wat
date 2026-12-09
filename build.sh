#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
npx --yes --package wabt wat2wasm game.wat -o game.wasm
# No --version: wasmcart-pack 0.39.0 or later takes it from the git tags
# (the tag at a clean v<semver> tag, else <last tag>-dev.g<commit>).
# CART_VERSION sets it by hand. art/ is the launcher art (art-src/ makes it).
npx --yes wasmcart pack --wasm game.wasm --name "Blocks 4 WAT" \
  --title "Blocks 4" \
  --description "A falling-block puzzle game written by hand in WebAssembly text: seven-piece bags, wall kicks, a ghost piece, four-line clears and its own three-voice soundtrack, all in about 5 KB of wasm at 1280x720." \
  --author "Luis Montes" \
  --art art/ \
  ${CART_VERSION:+--version "$CART_VERSION"} \
  --width 1280 --height 720 --controls dpad,a,b,x,y,start \
  -o blocks4-wat.wasc
echo "Built blocks4-wat.wasc"
