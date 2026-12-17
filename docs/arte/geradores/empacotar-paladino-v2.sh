#!/usr/bin/env bash
# Empacota dois PNGs transparentes do piloto: poses (repouso, passo A, passo B,
# defesa) e ataque (preparado, arma erguida, impacto, recuperação). Não gera arte.
set -euo pipefail

poses=${1:?Informe o PNG de poses}
attack=${2:?Informe o PNG de ataque}
output=${3:?Informe o caminho do atlas de saída}
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

# As duas fontes têm os pés em y=532. Os x de referência preservam a linha do
# corpo enquanto a capa e o martelo ocupam mais espaço em alguns quadros.
pack() {
  local src=$1 name=$2 cx=$3
  magick "$src" -crop "440x440+$((cx - 220))+100" +repage \
    -sample 56x56! -background none -gravity center -extent 64x64+0-3 \
    -channel A -threshold 50% +channel +dither -colors 32 \
    "PNG32:$scratch/$name.png"
}

pack "$poses" ready 272
pack "$poses" step-one 812
pack "$poses" step-two 1353
pack "$poses" guard 1887
pack "$attack" windup 796
pack "$attack" strike 1350
pack "$attack" recover 1886

row() {
  local a=$1 b=$2 c=$3 d=$4 name=$5
  magick "$scratch/$a.png" "$scratch/$b.png" "$scratch/$c.png" "$scratch/$d.png" +append "$scratch/$name.png"
}

row ready recover ready ready idle
row ready step-one ready step-two walk
row ready windup strike recover attack
row ready guard guard ready defend
magick "$scratch/idle.png" "$scratch/walk.png" "$scratch/attack.png" "$scratch/defend.png" \
  -append +dither -colors 32 -strip "PNG32:$output"
