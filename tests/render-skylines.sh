#!/usr/bin/env bash
# Labels and stacks the skyline renders from render-skylines.js into one sheet.
#   tests/render-skylines.sh <out-dir>

set -euo pipefail

OUT="${1:-/tmp/skyline-previews}"
FONT="$HOME/.config/omarchy/plugins/shaokun.sunset/fonts/ark-pixel-12px-monospaced-zh_hans.ttf"

cd "$OUT"

rows=()
while IFS=$'\t' read -r file key label; do
  magick -background "#191926" -font "$FONT" -fill "#8b7aa8" -pointsize 16 \
    "label:$label" "$file" -append "row-$key.png"
  rows+=("row-$key.png")
done < <(jq -r '.items[] | [.file, .key, .label] | @tsv' skylines.json)

magick -background "#191926" "${rows[@]}" -append "all-skylines.png"
rm -f row-*.png
echo "composed all-skylines.png"
