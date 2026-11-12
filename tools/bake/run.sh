#!/usr/bin/env bash
# Full light-bake: export the live scene, bake in Blender, denoise, install into src/assets/baked.
# usage: tools/bake/run.sh [dev-url=http://127.0.0.1:5199/] [size=2048] [samples=48]   (dev server must be running)
set -euo pipefail
URL=${1:-http://127.0.0.1:5199/}; SIZE=${2:-2048}; SAMPLES=${3:-48}
W=$(mktemp -d)
node tools/bake/export-scene.cjs "$URL" "$W/house.glb"
python3 tools/bake/bake.py "$W/house.glb" "$W/out" "$SIZE" "$SAMPLES" 2>&1 | grep -E "bake seconds|arch meshes|done|Error|Traceback" || true
python3 tools/bake/denoise.py "$W/out"
mkdir -p src/assets/baked && cp "$W/out/arch.glb" "$W/out/lightmap.jpg" src/assets/baked/
echo "baked -> src/assets/baked"
