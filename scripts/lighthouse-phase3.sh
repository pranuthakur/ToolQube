#!/usr/bin/env bash
# Phase-3 verification runs: 5x mobile + 3x desktop on representative pages.
set -u
export CHROME_PATH="C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
BASE="${1:-http://localhost:3100}"
OUT="audit-logs/performance-phase-3"
mkdir -p "$OUT"

PAGES="
home|/
tools|/tools
features|/features
about|/about
cat-pdf|/categories/pdf
cat-image|/categories/image
tool-merge-pdf|/tools/merge-pdf
tool-image-resizer|/tools/image-resizer
tool-docx-to-text|/tools/docx-to-text
tool-pdf-to-jpg|/tools/pdf-to-jpg
tool-word-counter|/tools/word-counter
tool-json-formatter|/tools/json-formatter
tool-audio-trimmer|/tools/audio-trimmer
tool-video-metadata-inspector|/tools/video-metadata-inspector
tool-percentage-calculator|/tools/percentage-calculator
tool-qr-code-generator|/tools/qr-code-generator
tool-color-palette-generator|/tools/color-palette-generator
"

run_set() {
  local preset="$1" pflag="$2" n="$3"
  echo "$PAGES" | while IFS='|' read -r name path; do
    [ -z "$name" ] && continue
    f="$OUT/${name}-${preset}-${n}.json"
    if [ -s "$f" ]; then echo "SKIP $name $preset $n"; continue; fi
    echo "=== $name $preset run $n ==="
    npx -y lighthouse@12 "$BASE$path" $pflag \
      --output=json --output-path="$f" \
      --chrome-flags="--headless=new --no-sandbox --disable-gpu" \
      --quiet || echo "FAILED $name $preset $n"
  done
}

for n in 1 2 3 4 5; do run_set mobile "" "$n"; done
for n in 1 2 3; do run_set desktop "--preset=desktop" "$n"; done
echo "ALL DONE"
