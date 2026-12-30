#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p w/build
node tools/build_ferry.mjs > w/build/ferry.h
emcc -std=c99 -Os -Wall -Wextra -Werror -Iw/build engine/field.c engine/video.c engine/ferry.c \
    --no-entry -sFILESYSTEM=0 -sINITIAL_MEMORY=1048576 -sSTACK_SIZE=65536 \
    -o w/build/ferry.wasm
cp w/build/ferry.wasm docs/engine/ferry.wasm
chmod 644 docs/engine/ferry.wasm
