#!/bin/sh
# Re-creates the optimized GLBs from pristine originals. Run from repo root with the ORIGINAL (unoptimized)
# ph-*.glb / car.glb in place (the script is not idempotent w.r.t. simplify: re-running on its own output
# simplifies a second time). Ratios are triangle-budget choices for props seen from > 1 m on a phone.
set -e
M=src/assets/models
run() { r=$1; shift; SIMPLIFY=$r node tools/optimize-glb.mjs "$@"; }
# small props (kettle, vase, clock, lamps, plant pots...) never fill more than ~100 px on a phone: 256 px textures
small() { r=$1; shift; TEX_MAX=256 SIMPLIFY=$r node tools/optimize-glb.mjs "$@"; }
run 0.3 $M/ph-plant-tall.glb
run 0.4 $M/ph-plant-big.glb $M/ph-dining-chair.glb $M/ph-mirror.glb
small 0.4 $M/ph-kettle.glb
run 0.5 $M/ph-cabinet.glb
small 0.5 $M/ph-vase.glb $M/ph-plant-small.glb
run 0.7 $M/ph-armchair.glb
small 0.7 $M/ph-pillows.glb $M/ph-desk-lamp.glb $M/ph-ceiling-lamp.glb
small 0 $M/ph-clock.glb $M/ph-frame-c.glb
run 0   $M/ph-coffee-table.glb $M/ph-desk.glb $M/ph-drawer.glb $M/ph-nightstand.glb $M/ph-shelves.glb $M/ph-side-table.glb $M/ph-sofa.glb
run 0.5 src/assets/car.glb
