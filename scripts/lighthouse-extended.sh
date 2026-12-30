#!/usr/bin/env bash
# Extended Lighthouse baseline: all indexable page types.
# Sequential runs only — no parallelism, to keep measurements stable.
set -u
export CHROME_PATH="C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
BASE="${1:-http://localhost:3100}"
OUT="audit-logs/lighthouse-baseline"
mkdir -p "$OUT"

PAGES="
tools|/tools
features|/features
about|/about
cat-pdf|/categories/pdf
cat-image|/categories/image
cat-document|/categories/document
cat-converter|/categories/converter
cat-text|/categories/text
cat-developer|/categories/developer
cat-audio|/categories/audio
cat-video|/categories/video
cat-calculator|/categories/calculator
cat-utility|/categories/utility
cat-color|/categories/color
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

for preset in mobile desktop; do
  if [ "$preset" = "desktop" ]; then PFLAG="--preset=desktop"; else PFLAG=""; fi
  echo "$PAGES" | while IFS='|' read -r name path; do
    [ -z "$name" ] && continue
    for i in 1 2 3; do
      f="$OUT/${name}-${preset}-${i}.json"
      if [ -s "$f" ]; then echo "SKIP $name $preset $i"; continue; fi
      echo "=== $name $preset run $i ==="
      npx -y lighthouse@12 "$BASE$path" $PFLAG \
        --output=json --output-path="$f" \
        --chrome-flags="--headless=new --no-sandbox --disable-gpu" \
        --quiet || echo "FAILED $name $preset $i"
    done
  done
done
echo "ALL DONE"
