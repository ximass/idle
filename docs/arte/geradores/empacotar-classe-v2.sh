#!/usr/bin/env bash
# Entrada: seis células RGBA de 64×64 já alinhadas, lado a lado nesta ordem:
# repouso, passo perto, passo longe, preparação, impacto, defesa. Apenas empacota.
set -euo pipefail

source_sheet=${1:?Informe a faixa de poses RGBA}
output=${2:?Informe o PNG de saída}
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
[[ $(magick identify -format '%wx%h' "$source_sheet") == 384x64 ]] || exit 2

magick "$source_sheet" -crop 64x64 +repage "$scratch/frame-%d.png"
row() {
  local name=$1
  shift
  local frames=()
  for n in "$@"; do frames+=("$scratch/frame-$n.png"); done
  magick "${frames[@]}" +append "$scratch/$name.png"
}

row idle 0 0 0 0
row walk 0 1 0 2
row attack 0 3 4 3
row defend 0 5 5 0
magick "$scratch/idle.png" "$scratch/walk.png" "$scratch/attack.png" "$scratch/defend.png" \
  -append +dither -colors 32 -strip "PNG32:$output"
