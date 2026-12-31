#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
test "$(git -C w/Peanut-GB rev-parse HEAD)" = d0bcca771c83a2638c93a9ae61f3d51f226dc905
git -C w/Peanut-GB diff --exit-code HEAD -- peanut_gb.h
emcc -O3 -Iw/Peanut-GB tools/reference.c --no-entry -sFILESYSTEM=0 -sINITIAL_MEMORY=1048576 -sSTACK_SIZE=65536 -o docs/reference/player.wasm
chmod 644 docs/reference/player.wasm
sed -n '1,30p' w/Peanut-GB/peanut_gb.h > docs/reference/LICENSE.txt
