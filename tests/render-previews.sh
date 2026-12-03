#!/usr/bin/env bash
# Finishes what render-previews.js starts: draws the strings over the base
# PNGs with the plugin's own pixel font, then assembles the contact sheet.
#   tests/render-previews.sh <out-dir>

set -euo pipefail

OUT="${1:-/tmp/sunset-previews}"
FONT="$HOME/.config/omarchy/plugins/shaokun.sunset/fonts/ark-pixel-12px-monospaced-zh_hans.ttf"

command -v magick >/dev/null || { echo "ImageMagick (magick) is required" >&2; exit 1; }
[[ -f $FONT ]] || { echo "pixel font not found: $FONT" >&2; exit 1; }

cd "$OUT"

width_of() {
  magick -background none -font "$FONT" -pointsize "$1" "label:$2" -format "%w" info:
}

compose() {
  local manifest="$1" out="$2"
  local -a args=()
  # Each entry: x, y, pointsize, colour, align, text — one per line.
  while IFS=$'\t' read -r x y ps color align text; do
    [[ -z ${x:-} ]] && continue
    if [[ $align == "right" ]]; then
      local w; w=$(width_of "$ps" "$text")
      x=$((x - w))
    elif [[ $align == "center" ]]; then
      local w; w=$(width_of "$ps" "$text")
      x=$((x - w / 2))
    fi
    args+=(\( -background none -font "$FONT" -fill "$color" -pointsize "$ps" "label:$text" \) -geometry "+${x}+${y}" -composite)
  done < <(jq -r '.texts[] | [.x, .y, .ps, .color, .align, .text] | @tsv' "$manifest")
  magick "$(jq -r .base "$manifest")" "${args[@]}" "$out"
}

names=$(ls texts-*.json | sed 's/texts-//;s/\.json//')
for name in $names; do
  compose "texts-$name.json" "card-$name.png"
  echo "composed card-$name.png"
done

# Contact sheet: every card in a column with its scenario label.
labels_legendary="史诗 94 · 火烧云"; labels_worth="值得 77 · 中云多、西侧略挡"
labels_meh="一般 48 · 云薄且低"; labels_clear="今夜 32 · 万里无云"
labels_lowblocked="明晚 24 · 低云压顶"; labels_westblocked="西侧 0 · 云挡光路"
labels_rain="雨 0 · 有雨"; labels_nodata="无数据 · 屏幕黑掉"

label_for() { eval "echo \${labels_$1-}"; }

montage_args=()
for name in $names; do
  montage_args+=("card-$name.png" -title "$(label_for "$name")")
  :
done

# A vertical stack keeps the pixel cards readable: label above each card.
# (The icon strip is not a forecast scenario, so it stays out of the stack.)
rows=()
for name in $names; do
  label=$(label_for "$name")
  [[ -z $label ]] && continue
  row="row-$name.png"
  magick -background "#191926" -font "$FONT" -fill "#8b7aa8" -pointsize 16 \
    "label:$label" "card-$name.png" -append "$row"
  rows+=("$row")
done
magick -background "#191926" "${rows[@]}" -append "all-cards.png"
rm -f row-*.png
echo "composed all-cards.png"
