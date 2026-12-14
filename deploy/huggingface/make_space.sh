#!/bin/sh
# Assembles a Hugging Face Space (Docker SDK) from this repository: code, the built-at-build-time frontend and the synthetic
# corridors only. Nothing from the NHAI sample: the allow-list below never names it, and the script stops if it finds any.
#
#   sh deploy/huggingface/make_space.sh /path/to/space-folder     (a clone of https://huggingface.co/spaces/<you>/pramaan)
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=${1:?give the folder of the cloned Space}
mkdir -p "$OUT"
cd "$ROOT"
for p in frontend/package.json frontend/package-lock.json frontend/index.html frontend/src frontend/public frontend/vite.config.ts \
         backend/requirements.txt backend/app backend/scripts backend/data/corridors; do
  mkdir -p "$OUT/$(dirname "$p")"; cp -R "$p" "$OUT/$p"
done
cp frontend/tsconfig*.json "$OUT/frontend/" 2>/dev/null || true
cp deploy/huggingface/Dockerfile "$OUT/Dockerfile"
cp deploy/huggingface/README.md "$OUT/README.md"
rm -f "$OUT/backend/data/corridors/nh753b.json"
find "$OUT" -name __pycache__ -prune -exec rm -rf {} +
if grep -rIl -i "nh753b\|kalyan\|ahmedpur" "$OUT/backend/data" 2>/dev/null; then echo "sample data found: stopped"; exit 1; fi
echo "Space ready in $OUT: git add -A && git commit -m 'PRAMAAN' && git push"
