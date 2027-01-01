#!/usr/bin/env python3
"""Gera o mapa de Campos Verdes: `ground.png`, `props.png` e `apps/web/src/field/maps/green-fields.ts`.

Só a biblioteca padrão; a semente é fixa e a saída é idêntica a cada execução. Uso, a partir da raiz:

    python3 docs/arte/geradores/campos/green_fields.py
"""
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import props  # noqa: E402
from ground import WATER_BLOBS, Ground  # noqa: E402
from pixel import Image, hash2, joined, walked  # noqa: E402

ROOT = Path(__file__).resolve().parents[4]
ASSETS = ROOT / "apps/web/src/assets/combat/fields/green-fields"
MAP_TS = ROOT / "apps/web/src/field/maps/green-fields.ts"

WIDTH, HEIGHT, SEED = 1536, 1024, 20261231
ROUTE_CLEARANCE = 150
SPAWN_MARGIN = 20

# Clareiras, em ordem de percurso (sentido horário).
ROUTE = ((488, 298), (1000, 250), (1292, 540), (1072, 748), (580, 718), (262, 440))

SPAWNS = (
    (150, 172), (420, 132), (768, 108), (962, 108), (1150, 132), (1380, 170), (100, 340), (1430, 372),
    (80, 640), (1440, 660), (1322, 868), (1040, 940), (690, 912), (560, 942), (372, 884), (170, 840),
    (330, 372), (1206, 372), (340, 668), (1196, 656), (470, 466), (610, 482), (918, 562), (1070, 540),
)


# Meia largura e meia altura da base sólida de cada quadro; quadros ausentes não bloqueiam.
FOOTPRINTS = {
    "oak-great": (34, 15), "oak-broad": (24, 12), "oak-light": (21, 11), "oak-broad-b": (23, 11), "oak-light-b": (20, 10), "tree-young": (12, 8),
    "pine-tall": (19, 11), "pine-small": (15, 9), "tree-dead": (19, 10),
    "thicket-wide": (74, 20), "thicket-small": (54, 17),
    "bush-round": (23, 11), "bush-berry": (21, 10), "bush-bloom": (27, 12),
    "rock-boulder": (34, 18), "rock-cluster": (27, 13), "rock-tall": (21, 12),
    "log": (48, 14), "stump": (19, 10), "fence": (50, 9), "signpost": (15, 8),
    "shrine": (50, 20), "pillar": (16, 9), "banner": (13, 7),
}

# (quadro, x, y) com (x, y) no centro da base no chão.
PLACEMENTS = (
    # Borda norte.
    ("thicket-wide", 70, 74), ("pine-tall", 182, 100), ("thicket-small", 278, 62), ("oak-light-b", 396, 92),
    ("pine-small", 474, 66), ("thicket-wide", 622, 58), ("pine-tall", 742, 74), ("thicket-small", 854, 62),
    ("oak-broad-b", 1058, 90), ("thicket-wide", 1200, 66), ("pine-tall", 1308, 104), ("oak-light", 1448, 108),
    ("pine-small", 1508, 162), ("bush-round", 238, 112), ("rock-cluster", 682, 96), ("bush-bloom", 906, 94),
    # Segunda fileira, que fecha os vãos da mata.
    ("thicket-small", 150, 36), ("thicket-wide", 366, 30), ("thicket-small", 540, 22), ("thicket-small", 690, 24),
    ("thicket-wide", 964, 36), ("thicket-small", 1100, 24), ("thicket-small", 1372, 40), ("thicket-wide", 16, 160),
    ("thicket-small", 8, 390), ("thicket-small", 4, 636), ("thicket-small", 1528, 190), ("thicket-small", 1530, 440),
    ("thicket-small", 1532, 584),
    # Borda oeste.
    ("oak-broad", 62, 206), ("thicket-small", 30, 308), ("pine-tall", 56, 446), ("bush-berry", 306, 790),
    ("thicket-small", 34, 558), ("oak-light-b", 64, 700), ("pine-small", 24, 790), ("tree-young", 122, 242),
    # Borda leste.
    ("thicket-small", 1500, 260), ("oak-broad-b", 1478, 372), ("pine-tall", 1508, 486), ("bush-round", 1418, 336),
    ("oak-light", 1500, 704), ("thicket-small", 1508, 736), ("pine-small", 1442, 782),
    # Borda sul e lagoa.
    ("rock-boulder", 290, 1006), ("bush-round", 40, 850), ("rock-cluster", 232, 888), ("oak-broad-b", 458, 1018),
    ("bush-bloom", 542, 1010), ("thicket-small", 672, 1022), ("rock-cluster", 826, 1006), ("bush-berry", 900, 1014),
    ("thicket-wide", 1030, 1024), ("bush-round", 1148, 1002), ("tree-dead", 1224, 990),
    # Canto pedregoso.
    ("rock-boulder", 1404, 912), ("rock-tall", 1338, 990), ("rock-boulder", 1494, 992), ("rock-cluster", 1462, 862),
    ("pine-small", 1508, 874), ("stump", 1282, 942),
    # Bosque central com o oratório.
    ("oak-great", 808, 520), ("shrine", 700, 512), ("banner", 768, 532), ("pillar", 636, 538),
    ("bush-round", 886, 532), ("rock-cluster", 916, 432),
    # Entre as clareiras.
    ("oak-light-b", 540, 484), ("rock-boulder", 494, 520), ("bush-berry", 562, 530),
    ("log", 1002, 500), ("stump", 1064, 456), ("tree-young", 978, 452),
    ("fence", 1352, 318), ("signpost", 1052, 574), ("rock-tall", 172, 296),
    ("bush-bloom", 552, 108), ("tree-young", 1366, 236),
    # Cantos de fora do circuito, para não sobrar relva vazia.
    ("oak-light", 232, 262), ("bush-round", 250, 170), ("oak-light-b", 1302, 252), ("rock-cluster", 1220, 186),
    ("oak-broad", 214, 752), ("stump", 310, 726), ("oak-light", 1318, 748), ("bush-round", 1280, 850),
)

# Capins e flores: enfeites sem colisão.
SOFT = (
    ("tallgrass-wide", 210, 150), ("tallgrass-small", 470, 150), ("tallgrass-wide", 910, 140),
    ("tallgrass-small", 1110, 132), ("tallgrass-wide", 1416, 232), ("tallgrass-small", 1388, 470),
    ("tallgrass-wide", 1404, 704), ("tallgrass-small", 1262, 996), ("tallgrass-wide", 640, 960),
    ("tallgrass-small", 952, 968), ("tallgrass-wide", 96, 600), ("tallgrass-small", 120, 330),
    ("tallgrass-wide", 330, 932), ("tallgrass-small", 20, 884), ("tallgrass-wide", 210, 902),
    ("tallgrass-small", 598, 508), ("tallgrass-wide", 920, 500), ("tallgrass-small", 446, 512),
    ("tallgrass-small", 1030, 514), ("tallgrass-wide", 1452, 548), ("tallgrass-small", 1110, 1012),
    ("tallgrass-small", 524, 478), ("tallgrass-small", 558, 484), ("tallgrass-small", 962, 454),
    ("tallgrass-small", 996, 460), ("tallgrass-small", 826, 492), ("flowers-white", 516, 464),
    ("tallgrass-wide", 934, 648), ("flowers-white", 962, 652), ("tallgrass-small", 1112, 566),
    ("flowers-blue", 1092, 570), ("tallgrass-small", 446, 396), ("flowers-blue", 466, 400),
    ("tallgrass-wide", 892, 398), ("flowers-white", 992, 882), ("flowers-blue", 612, 866),
    ("flowers-white", 664, 544), ("flowers-blue", 738, 550), ("flowers-white", 862, 528),
    ("flowers-blue", 522, 540), ("flowers-white", 140, 254), ("flowers-blue", 962, 514),
    ("flowers-white", 510, 110), ("flowers-blue", 1100, 108), ("flowers-white", 1420, 674),
    ("flowers-blue", 136, 722), ("flowers-white", 590, 990), ("flowers-blue", 1180, 960),
)

# Trilhas: (pontos, meia largura). O circuito serpenteia em volta da linha pisada; entram um caminho do oeste, a saída
# nordeste, a rampa para o canto pedregoso e o ramal do oratório.
SHRINE_TRAIL = ((606, 286), (640, 350), (604, 420), (630, 516), (696, 572), (716, 660), (776, 732), (802, 790),
                (836, 852), (772, 940), (784, 1060))
LOOP = walked(ROUTE, SEED + 40)
TRAILS = (
    (((-30, 396), (96, 418), (188, 428), LOOP[5][0]), 19),
    (joined(LOOP[5], LOOP[0]), 19),
    ((LOOP[1][0], (1104, 236), (1212, 228), (1300, 212), (1394, 228), (1452, 292), (1570, 302)), 19),
    (joined(LOOP[1], LOOP[2]), 17),
    (joined(LOOP[3], LOOP[4]), 17),
    ((LOOP[3][0], (1160, 768), (1250, 778), (1330, 832), (1420, 900)), 17),
    (SHRINE_TRAIL, 15),
)


ROCKY = ((1430, 946, 170, 108), (1318, 912, 92, 58), (1484, 838, 84, 52))

CLOVER = (
    (214, 214, 60, 30), (600, 150, 70, 26), (1062, 160, 54, 28), (1380, 340, 40, 56), (128, 580, 46, 50),
    (520, 600, 52, 24), (1010, 590, 60, 26), (1346, 790, 56, 34), (640, 900, 74, 30), (960, 902, 60, 28),
    (322, 822, 50, 26), (880, 556, 40, 20), (976, 626, 66, 32), (1090, 540, 40, 24), (430, 430, 46, 26),
)

# Flores: (x, y, raio, pétala). Concentradas em bordas e junto dos objetos.
FLOWERS = (
    (132, 138, 36, 0), (336, 128, 30, 2), (566, 140, 26, 4), (830, 122, 40, 0), (1010, 130, 24, 6),
    (1246, 130, 34, 2), (1404, 200, 30, 4), (1424, 430, 34, 0), (1372, 632, 28, 2), (1394, 752, 36, 6),
    (1180, 918, 40, 0), (930, 944, 30, 4), (602, 958, 34, 2), (392, 942, 30, 0), (112, 790, 38, 6),
    (108, 664, 30, 4), (96, 190, 26, 2), (548, 556, 30, 0), (876, 548, 26, 4), (654, 462, 22, 2),
    (1014, 536, 24, 0), (262, 860, 24, 2), (228, 468, 20, 0), (470, 876, 20, 4),
    (946, 640, 48, 0), (1010, 668, 30, 2), (1104, 556, 36, 4), (452, 404, 34, 2), (902, 392, 30, 6),
    (636, 868, 40, 0), (1008, 874, 34, 4), (398, 560, 30, 6),
)


def obstacles():
    """Uma elipse por objeto sólido, um pouco acima do pé, mais a água."""
    out = []
    for frame, x, y in PLACEMENTS:
        rx, ry = FOOTPRINTS[frame]
        out.append((x, y - round(ry * 0.6), rx, ry))
    out.extend((cx, cy, rx, ry) for cx, cy, rx, ry in WATER_BLOBS)
    return out


def distance_to_ellipse(point, ellipse):
    cx, cy, rx, ry = ellipse
    px, py = point
    if ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1:
        return 0.0
    return min(math.hypot(px - cx - rx * math.cos(i / 90 * math.pi), py - cy - ry * math.sin(i / 90 * math.pi))
               for i in range(180))


def check_layout(solid):
    problems = []
    for point in ROUTE:
        gap = min(distance_to_ellipse(point, o) for o in solid)
        if gap < ROUTE_CLEARANCE:
            worst = min(solid, key=lambda o: distance_to_ellipse(point, o))
            problems.append(f"clareira {point}: livre só {gap:.0f}px por causa de {worst}")
    for point in SPAWNS:
        gap = min(distance_to_ellipse(point, o) for o in solid)
        if gap < SPAWN_MARGIN:
            problems.append(f"surgimento {point}: a {gap:.0f}px de um obstáculo")
    for i, start in enumerate(ROUTE):
        end = ROUTE[(i + 1) % len(ROUTE)]
        for k in range(41):
            point = tuple(start[a] + (end[a] - start[a]) * k / 40 for a in (0, 1))
            if any(distance_to_ellipse(point, o) < 16 for o in solid):
                problems.append(f"trecho {start}-{end}: obstáculo em {tuple(map(round, point))}")
                break
    if problems:
        raise SystemExit("layout inválido:\n" + "\n".join(problems))


def shadow_mask():
    """Sombra de cada objeto, para baixo e à direita (luz no alto à esquerda)."""
    rng = random.Random(SEED + 7)
    mask = set()

    def ellipse(cx, cy, rx, ry, rim=0.0):
        for y in range(max(0, int(cy - ry) - 1), min(HEIGHT, int(cy + ry) + 2)):
            for x in range(max(0, int(cx - rx) - 1), min(WIDTH, int(cx + rx) + 2)):
                d = math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry)
                if d <= 1 - rim or (d <= 1 and (x + y) % 2 == 0):
                    mask.add(y * WIDTH + x)

    for frame, x, y in PLACEMENTS:
        rx, ry = FOOTPRINTS[frame]
        if frame.startswith(("oak", "tree-young", "pine", "thicket")):
            spread = {"oak-great": 74, "oak-broad": 52, "oak-light": 46, "oak-broad-b": 49, "oak-light-b": 42, "tree-young": 30, "pine-tall": 34,
                      "pine-small": 27, "thicket-wide": 86, "thicket-small": 66}[frame]
            cx, cy = x + spread * 0.34, y + 1
            ellipse(cx, cy, spread * 0.74, spread * 0.27, rim=0.12)
            # Recorte de folhas na borda da sombra.
            for _ in range(int(spread * 0.8)):
                a = rng.uniform(0, math.tau)
                r = rng.uniform(0.82, 1.16)
                ellipse(cx + math.cos(a) * spread * 0.74 * r, cy + math.sin(a) * spread * 0.29 * r,
                        rng.uniform(3, 7), rng.uniform(2, 4))
        elif frame == "tree-dead":
            ellipse(x + 8, y - 1, 24, 8, rim=0.2)
        else:
            ellipse(x + rx * 0.26, y - ry * 0.18, rx * 1.12, ry * 0.72, rim=0.22)
    for frame, x, y in SOFT:
        ellipse(x + 4, y - 1, 14 if frame.endswith("wide") else 10, 4, rim=0.45)
    # Manchas de luz filtrada dentro das sombras grandes.
    for key in list(mask):
        x, y = key % WIDTH, key // WIDTH
        if hash2(x // 5, y // 3, SEED) > 0.955 and (key - 4 * WIDTH) in mask and (key + 4 * WIDTH) in mask:
            mask.discard(key)
    return mask


def build_ground():
    ground = Ground(WIDTH, HEIGHT, SEED)
    ground.grass()
    ground.texture(ROUTE)
    ground.clover(CLOVER)
    ground.rocky(ROCKY)
    ground.trails(TRAILS)
    ground.stepping_stones(SHRINE_TRAIL, 330, 760)
    ground.water()
    ground.litter(tuple((x + 14, y + 4, 56, 24, 34) for frame, x, y in PLACEMENTS
                        if frame.startswith(("oak", "tree"))))
    ground.flowers(FLOWERS)
    ground.scatter(210)
    ground.shade(shadow_mask())
    return ground.img


def build_atlas(frames, width=640):
    """Empacota por prateleiras, do mais alto ao mais baixo."""
    boxes, x, y, shelf = {}, 1, 1, 0
    for name in sorted(frames, key=lambda n: (-frames[n].h, n)):
        frame = frames[name]
        if x + frame.w + 1 > width:
            x, y, shelf = 1, y + shelf + 2, 0
        boxes[name] = (x, y, frame.w, frame.h)
        x += frame.w + 2
        shelf = max(shelf, frame.h)
    atlas = Image(width, y + shelf + 1)
    for name, (bx, by, _, _) in boxes.items():
        atlas.paste(frames[name], bx, by)
    return atlas, boxes


def typescript(frames, boxes, placed, solid):
    def points(items):
        rows = [", ".join(f"{{ x: {x}, y: {y} }}" for x, y in items[i:i + 4]) for i in range(0, len(items), 4)]
        return "".join(f"    {row},\n" for row in rows)

    frame_rows = "".join(
        f'    "{n}": {{ x: {boxes[n][0]}, y: {boxes[n][1]}, width: {boxes[n][2]}, height: {boxes[n][3]} }},\n'
        for n in frames)
    placement_rows = "".join(f'    {{ frame: "{f}", x: {x}, y: {y} }},\n' for f, x, y in placed)
    obstacle_rows = "".join(f"    {{ x: {x}, y: {y}, rx: {rx}, ry: {ry} }},\n" for x, y, rx, ry in solid)
    return f'''// Gerado por docs/arte/geradores/campos/green_fields.py. Não editar à mão: altere o gerador e rode de novo.
import ground from "../../assets/combat/fields/green-fields/ground.png";
import props from "../../assets/combat/fields/green-fields/props.png";
import type {{ FieldMap }} from "../field-map.js";

/**
 * Campos Verdes. `x` e `y` de cada objeto são o centro da base: o quadro é desenhado com o meio da borda inferior
 * nesse ponto (origem 0,5 × 1) e ordenado em profundidade por `y`.
 */
export const greenFieldsMap: FieldMap = {{
  id: "green-fields",
  width: {WIDTH},
  height: {HEIGHT},
  ground,
  props,
  propFrames: {{
{frame_rows}  }},
  placements: [
{placement_rows}  ],
  obstacles: [
{obstacle_rows}  ],
  route: [
{points(ROUTE)}  ],
  spawns: [
{points(SPAWNS)}  ],
}};
'''


def main():
    solid = obstacles()
    check_layout(solid)
    frames = props.build()
    atlas, boxes = build_atlas(frames)
    ground = build_ground()
    placed = sorted(PLACEMENTS + SOFT, key=lambda p: (p[2], p[1]))
    ASSETS.mkdir(parents=True, exist_ok=True)
    MAP_TS.parent.mkdir(parents=True, exist_ok=True)
    ground.save(ASSETS / "ground.png", transparent=False)
    atlas.save(ASSETS / "props.png", transparent=True)
    MAP_TS.write_text(typescript(frames, boxes, placed, solid), encoding="utf-8")
    print(f"ground {ground.w}x{ground.h}, props {atlas.w}x{atlas.h}, {len(frames)} quadros, "
          f"{len(placed)} objetos, {len(solid)} obstáculos")


if __name__ == "__main__":
    main()
