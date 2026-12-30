#!/usr/bin/env bash
# Runs Lighthouse baseline: 3x mobile + 3x desktop against the standalone prod build.
set -u
export CHROME_PATH="C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
URL="${1:-http://localhost:3100/}"
OUT="audit-logs/lighthouse-baseline"
mkdir -p "$OUT"

for preset in mobile desktop; do
  if [ "$preset" = "desktop" ]; then PFLAG="--preset=desktop"; else PFLAG=""; fi
  for i in 1 2 3; do
    echo "=== $preset run $i ==="
    npx -y lighthouse@12 "$URL" $PFLAG \
      --output=json --output-path="$OUT/$preset-$i.json" \
      --chrome-flags="--headless=new --no-sandbox --disable-gpu" \
      --quiet || echo "FAILED $preset $i"
  done
done
echo "ALL DONE"
