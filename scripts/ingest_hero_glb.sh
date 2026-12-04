#!/usr/bin/env bash
# One-command Tripo Studio Hero GLB Ingestion, Blender Normalization & Meshopt/WebP Compression Pipeline.
#
# Usage:
#   bash scripts/ingest_hero_glb.sh <raw_input.glb> <hero_name> <target_length_m> [max_tris] [rotate_z_deg]
#
# Example:
#   bash scripts/ingest_hero_glb.sh assets-src/incoming/locomotive.glb sky-locomotive 9.5 36000 0
#
# Outputs:
#   - public/assets/hero/<hero_name>-v01.glb         (normalized + Meshopt/WebP compressed, ~1.2-2.5 MB)
#   - assets-src/blender/renders/<hero_name>-review.png (4-angle Blender Cycles studio review sheet)

set -euo pipefail

if [ "$#" -lt 3 ]; then
  echo "Usage: $0 <raw_input.glb> <hero_name> <target_length_m> [max_tris=32000] [rotate_z_deg=0]"
  exit 1
fi

RAW_INPUT="$1"
HERO_NAME="$2"
TARGET_LEN="$3"
MAX_TRIS="${4:-32000}"
ROT_Z="${5:-0}"

TMP_GLB="assets-src/blender/${HERO_NAME}-normalized.glb"
FINAL_GLB="public/assets/hero/${HERO_NAME}-v01.glb"
REVIEW_PNG="assets-src/blender/renders/${HERO_NAME}-review.png"

mkdir -p assets-src/blender/renders public/assets/hero

echo "[1/2] Running Blender 4.0 normalization, decimation & 4-view studio review..."
blender --background --python assets-src/blender/process_hero_glb.py -- \
  --input "$RAW_INPUT" \
  --output "$TMP_GLB" \
  --review "$REVIEW_PNG" \
  --target-length "$TARGET_LEN" \
  --max-tris "$MAX_TRIS" \
  --rotate-z-deg "$ROT_Z" \
  --max-tex 2048

echo "[2/2] Running gltf-transform Meshopt + WebP compression..."
if npx --no-install gltf-transform --version >/dev/null 2>&1; then
  npx --no-install gltf-transform optimize "$TMP_GLB" "$FINAL_GLB" \
    --compress meshopt \
    --texture-compress webp \
    --texture-size 1024 \
    --simplify false
else
  echo "[warn] gltf-transform CLI not installed; copying Blender-normalized GLB directly."
  cp "$TMP_GLB" "$FINAL_GLB"
fi

echo "Done!"
ls -lh "$RAW_INPUT" "$TMP_GLB" "$FINAL_GLB" "$REVIEW_PNG"
