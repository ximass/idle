#!/usr/bin/env python3
"""Gera o mapa da Orla do Bosque: `ground.png`, `props.png` e `apps/web/src/field/maps/eldoria-outskirts.ts`.

A mata alta fecha o norte e o oeste; a estrada antiga, com marcos de pedra e um pórtico caído, segue para leste e sul.
Só a biblioteca padrão; a semente é fixa e a saída é idêntica a cada execução. Uso, a partir da raiz:

    python3 docs/arte/geradores/campos/eldoria_outskirts.py
"""
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import props  # noqa: E402
import eldoria_common as common  # noqa: E402
import eldoria_props as eldoria  # noqa: E402
from eldoria_props import LEAF_DEEP  # noqa: E402
from pixel import joined, ramp, walked  # noqa: E402
from props import BERRY, BLOOM, LEAF, LEAF_WARM  # noqa: E402

SEED = 20270110
GRASS = ramp("#152521 #1e3428 #29442b #35552d #43662f #507532 #618436 #7b963d")
DIRT = ramp("#2e2318 #433220 #5a4428 #705833 #86703f #9b8450 #b29c68")
FOREST_FLOOR = ramp("#1a1a15 #27221a #352c1e #453823 #5a4a2b")

# Clareiras, em ordem de percurso (sentido horário).
ROUTE = ((560, 268), (996, 356), (1286, 644), (960, 766), (540, 648), (262, 420))

SPAWNS = (
    (178, 134), (430, 128), (690, 136), (756, 130), (864, 140), (1100, 146), (1244, 140), (1402, 164), (96, 330),
    (1446, 320), (86, 505), (1448, 505), (102, 690), (1440, 730), (196, 936), (372, 926), (530, 930), (772, 930),
    (1030, 926), (1190, 930), (1362, 930), (316, 372), (1220, 372), (330, 660), (1180, 668), (522, 448),
    (610, 505), (768, 360), (956, 478), (902, 602), (768, 668),
)


# Meia largura e meia altura da base sólida de cada quadro; quadros ausentes não bloqueiam.
FOOTPRINTS = {
    "oak-great": (31, 14), "oak-broad": (22, 11), "oak-light": (18, 10), "beech-tall": (24, 12),
    "beech-slim": (19, 10), "beech-bent": (22, 11), "pine-tall": (20, 11), "pine-small": (15, 9),
    "thicket-wide": (68, 19), "thicket-small": (50, 16), "tree-dead": (19, 10),
    "bramble-wide": (40, 13), "bramble-mid": (30, 11), "bramble-low": (25, 9),
    "bush-dark": (23, 11), "bush-berry": (21, 10),
    "menhir-tall": (20, 10), "menhir-mid": (19, 9), "menhir-broken": (20, 9), "cairn": (23, 11),
    "marker-post": (13, 7), "wall-ruin": (44, 11), "wall-ruin-short": (28, 10), "old-gate": (54, 17),
    "log": (48, 14), "stump": (19, 10), "rock-boulder": (34, 18), "rock-cluster": (27, 13),
}

CANOPIES = {
    "oak-great": 66, "oak-broad": 52, "oak-light": 42, "beech-tall": 46, "beech-slim": 36, "beech-bent": 40,
    "pine-tall": 34, "pine-small": 27, "thicket-wide": 78, "thicket-small": 60,
}

# (quadro, x, y) com (x, y) no centro da base no chão.
PLACEMENTS = (
    # Mata alta do norte: três fileiras desencontradas.
    ("thicket-wide", 40, 34), ("thicket-small", 186, 24), ("thicket-wide", 318, 30), ("thicket-small", 468, 20),
    ("thicket-wide", 600, 26), ("thicket-small", 744, 18), ("thicket-wide", 880, 30), ("thicket-small", 1022, 22),
    ("thicket-wide", 1160, 26), ("thicket-small", 1300, 30), ("thicket-wide", 1470, 36),
    ("oak-broad", 62, 92), ("beech-tall", 150, 74), ("pine-tall", 236, 96), ("oak-great", 340, 108),
    ("beech-slim", 444, 84), ("pine-small", 512, 62), ("beech-bent", 576, 96), ("oak-light", 694, 68),
    ("pine-tall", 784, 92), ("beech-tall", 868, 70), ("oak-broad", 998, 80), ("pine-small", 1102, 66),
    ("beech-slim", 1178, 110), ("oak-great", 1296, 98), ("pine-tall", 1416, 92), ("oak-light", 1500, 128),
    ("bramble-mid", 260, 128), ("bramble-low", 652, 118), ("bramble-wide", 932, 106), ("bramble-low", 1356, 136),
    # Mata do oeste.
    ("beech-tall", 40, 214), ("pine-tall", 108, 198), ("oak-broad", 24, 318), ("bramble-mid", 112, 270),
    ("beech-slim", 66, 420), ("thicket-small", 14, 470), ("pine-small", 188, 268), ("oak-great", 38, 604),
    ("beech-bent", 100, 756), ("pine-tall", 32, 744), ("bramble-wide", 68, 848), ("oak-broad", 36, 920),
    ("thicket-small", 30, 1004), ("tree-dead", 130, 878),
    # Borda leste, mais aberta.
    ("pine-tall", 1504, 224), ("oak-light", 1470, 300), ("bramble-mid", 1446, 214), ("beech-slim", 1504, 446),
    ("thicket-small", 1526, 512), ("oak-broad", 1494, 646), ("pine-small", 1478, 596), ("rock-cluster", 1490, 690),
    ("beech-bent", 1500, 832), ("pine-tall", 1446, 880), ("oak-light", 1506, 966), ("menhir-mid", 1372, 430),
    # Borda sul.
    ("bramble-wide", 182, 1004), ("rock-boulder", 286, 1014), ("thicket-small", 410, 1024), ("bramble-low", 494, 970),
    ("pine-small", 590, 1020), ("wall-ruin", 690, 984), ("thicket-small", 872, 1024), ("bramble-mid", 958, 978),
    ("menhir-broken", 1096, 962), ("thicket-wide", 1190, 1024), ("rock-cluster", 1312, 986), ("bramble-low", 1392, 1008),
    # Faixa central: o pórtico caído e os marcos da estrada antiga.
    ("old-gate", 768, 540), ("menhir-tall", 660, 520), ("menhir-mid", 880, 556), ("wall-ruin-short", 904, 512),
    ("bush-dark", 850, 520), ("marker-post", 836, 600), ("bramble-low", 704, 484),
    ("beech-tall", 300, 896), ("bush-berry", 636, 476), ("menhir-broken", 470, 490), ("bramble-wide", 340, 160),
    ("rock-boulder", 226, 764), ("bush-berry", 308, 792), ("log", 140, 280),
    ("cairn", 1022, 548), ("oak-light", 1062, 578), ("rock-cluster", 956, 580), ("stump", 1340, 806),
    ("tree-dead", 970, 560), ("wall-ruin", 1346, 356), ("bramble-low", 1412, 372), ("marker-post", 1060, 540),
    # Sinais junto às clareiras.
    ("menhir-tall", 556, 112), ("marker-post", 1032, 124), ("stump", 398, 874), ("menhir-mid", 1170, 874),
    # Cantos de fora do circuito.
    ("oak-light", 282, 236), ("beech-slim", 1286, 250), ("beech-slim", 1330, 904),
)

# Samambaias, capins e flores: enfeites sem colisão.
SOFT = (
    ("tallgrass-fern", 118, 140), ("tallgrass-fern-small", 204, 122), ("tallgrass-fern", 396, 130),
    ("tallgrass-fern-small", 472, 112), ("tallgrass-fern", 548, 128), ("tallgrass-fern-small", 738, 108),
    ("tallgrass-fern", 828, 124), ("tallgrass-fern-small", 1052, 108), ("tallgrass-fern", 1128, 124),
    ("tallgrass-fern-small", 1236, 128), ("tallgrass-fern", 1462, 152), ("tallgrass-fern", 96, 232),
    ("tallgrass-fern-small", 130, 352), ("tallgrass-fern", 74, 488), ("tallgrass-fern-small", 130, 600),
    ("tallgrass-fern", 138, 700), ("tallgrass-fern-small", 82, 758), ("tallgrass-fern", 148, 920),
    ("tallgrass-fern-small", 330, 1010), ("tallgrass-fern", 452, 500), ("tallgrass-fern-small", 532, 610),
    ("tallgrass-fern", 1088, 600), ("tallgrass-fern-small", 898, 596), ("tallgrass-fern", 1420, 420),
    ("tallgrass-wide", 594, 508), ("tallgrass-small", 700, 556), ("tallgrass-wide", 842, 586),
    ("tallgrass-small", 920, 528), ("tallgrass-wide", 320, 520), ("tallgrass-small", 1242, 512),
    ("tallgrass-wide", 1336, 566), ("tallgrass-small", 246, 862), ("tallgrass-wide", 640, 944),
    ("tallgrass-small", 1150, 970), ("tallgrass-wide", 1420, 946), ("tallgrass-small", 1388, 646),
    ("tallgrass-small", 506, 196), ("tallgrass-small", 966, 180), ("tallgrass-wide", 1446, 392),
    # Capim e samambaia entre as clareiras de baixo.
    ("tallgrass-wide", 500, 884), ("tallgrass-fern", 546, 912), ("tallgrass-small", 588, 872),
    ("tallgrass-fern-small", 430, 900), ("tallgrass-wide", 956, 906), ("tallgrass-fern", 1036, 896),
    ("tallgrass-small", 1096, 872), ("tallgrass-fern-small", 862, 914), ("tallgrass-wide", 200, 888),
    ("tallgrass-small", 1350, 880), ("tallgrass-fern", 500, 660), ("tallgrass-small", 560, 648),
    ("tallgrass-wide", 1010, 668), ("tallgrass-fern-small", 956, 650), ("flowers-white", 520, 894),
    ("flowers-blue", 1070, 910), ("flowers-white", 536, 640),
    ("flowers-white", 696, 532), ("flowers-blue", 838, 606), ("flowers-white", 1060, 602),
    ("flowers-blue", 250, 540), ("flowers-white", 1350, 484), ("flowers-blue", 566, 946),
    ("flowers-white", 902, 940), ("flowers-blue", 1394, 236),
)

# Estrada antiga: do oeste, pelas clareiras de cima, até a saída a sudeste. A volta por baixo é mais estreita e um
# ramal segue para leste. O traçado serpenteia em volta da linha pisada.
LOOP = walked(ROUTE, SEED + 40)
ROAD = joined(((-40, 468), (96, 452), (186, 432), LOOP[5][0]), LOOP[5], LOOP[0])
EAST_ROAD = joined(LOOP[1], (LOOP[2][0], (1280, 744), (1242, 850), (1236, 960), (1250, 1060)))
EAST_BRANCH = (LOOP[1][0], (1096, 302), (1220, 280), (1366, 262), (1480, 276), (1580, 260))
SOUTH_ROAD = joined(LOOP[2], LOOP[3], LOOP[4])
GATE_PATH = ((768, 310), (730, 400), (770, 500), (764, 588), (800, 658), (768, 712))
TRAILS = ((ROAD, 22), (EAST_ROAD, 21), (EAST_BRANCH, 19), (SOUTH_ROAD, 17), (GATE_PATH, 13))

# Chão de folhas secas sob a mata: (cx, cy, rx, ry).
LITTER_BEDS = (
    (90, 80, 130, 60), (330, 92, 120, 48), (560, 84, 100, 40), (840, 72, 90, 36), (1310, 80, 130, 44),
    (50, 230, 74, 110), (44, 640, 80, 120), (60, 910, 90, 90), (1496, 870, 70, 90), (1510, 190, 60, 90),
)

CLOVER = (
    (132, 180, 46, 26), (610, 150, 56, 24), (1010, 160, 52, 26), (540, 440, 66, 30), (900, 640, 60, 26),
    (1070, 640, 40, 20), (430, 900, 70, 30), (860, 900, 60, 28), (1340, 640, 40, 46), (170, 620, 40, 44),
)

FLOWERS = (
    (196, 170, 26, 0), (604, 176, 22, 4), (1012, 164, 24, 0), (1404, 208, 28, 4), (1368, 430, 28, 0),
    (600, 430, 30, 4), (918, 432, 28, 0), (326, 592, 32, 4), (1100, 640, 24, 0), (490, 902, 30, 4),
    (880, 910, 28, 0), (1140, 906, 26, 4), (162, 610, 22, 0), (1402, 760, 28, 4),
)


def build_frames():
    berry = ((0, 0, BERRY[1]), (1, 0, BERRY[1]), (0, 1, BERRY[0]), (1, 1, BERRY[0]), (0, 0, BERRY[2]))
    return {
        # Os seis primeiros nomes também preenchem a mata além das bordas, na cena.
        "oak-great": eldoria.tall_tree(211, LEAF_DEEP, 66, 150, 24, lean=-4, bole=0.44),
        "oak-broad": eldoria.tall_tree(223, LEAF, 52, 136, 17, lean=5, bole=0.46),
        "oak-light": eldoria.tall_tree(227, LEAF_WARM, 42, 120, 13, lean=-6, bole=0.48),
        "pine-tall": props.pine(229, 140, 36),
        "thicket-wide": props.thicket(233, 76, 100, LEAF_DEEP),
        "thicket-small": props.thicket(239, 58, 84, LEAF_DEEP),
        # Árvores de fuste alto, só dentro do mapa.
        "beech-tall": eldoria.tall_tree(241, LEAF, 46, 174, 17, lean=3, bole=0.58),
        "beech-slim": eldoria.tall_tree(251, LEAF_DEEP, 36, 160, 12, lean=-3, bole=0.6),
        "beech-bent": eldoria.tall_tree(257, LEAF, 40, 152, 15, lean=13, bole=0.54),
        "pine-small": props.pine(263, 102, 27),
        "tree-dead": props.dead_tree(269),
        "bramble-wide": eldoria.bramble(271, 40, 34, berries=14),
        "bramble-mid": eldoria.bramble(277, 29, 31, berries=9),
        "bramble-low": eldoria.bramble(281, 24, 23, berries=5),
        "bush-dark": props.bush(283, LEAF_DEEP, 23, 18),
        "bush-berry": props.bush(293, LEAF, 21, 15, dots=berry, count=8),
        "menhir-tall": eldoria.menhir(307, 14, 68, lean=-3, glyph=0, lit=True),
        "menhir-mid": eldoria.menhir(311, 15, 50, lean=4, glyph=1),
        "menhir-broken": eldoria.menhir(313, 16, 34, lean=2, glyph=2, broken=True),
        "cairn": eldoria.cairn(317),
        "marker-post": eldoria.marker_post(331),
        "wall-ruin": eldoria.wall_ruin(337),
        "wall-ruin-short": eldoria.wall_ruin(347, columns=(1, 3, 2)),
        "old-gate": eldoria.old_gate(349),
        "log": props.log(353),
        "stump": props.stump(359),
        "rock-boulder": props.rocks(367, ((8, 8, 23, 40), (-19, 0, 18, 24), (20, 0, 12, 18)), 52),
        "rock-cluster": props.rocks(373, ((-10, 5, 16, 22), (13, 2, 16, 20), (-1, 0, 9, 11)), 30),
        "tallgrass-fern": eldoria.fern(379, 25),
        "tallgrass-fern-small": eldoria.fern(383, 17, level=5),
        "tallgrass-wide": props.tall_grass(389, 28, 20, 40),
        "tallgrass-small": props.tall_grass(397, 17, 15, 22),
        "flowers-white": props.flower_patch(401, (BLOOM[2], BLOOM[1]), 5, 28),
        "flowers-blue": props.flower_patch(409, (BLOOM[5], BLOOM[4]), 4, 22),
    }


def tone(x, y):
    """Clareiras mais claras; a mata escurece o norte e o oeste."""
    near = common.inside_clearing(x, y, ROUTE, 230, 165)
    light = 0.9 * max(0.0, min(1.0, (1.35 - near) / 0.7))
    edge = min(x * 0.85, y * 1.1, (common.WIDTH - x) * 1.45, (common.HEIGHT - y) * 1.6)
    return light - (max(0.0, 1 - edge / 250) ** 1.3) * 2.9


def build_ground(_solid):
    ground = common.EldoriaGround(SEED, GRASS, DIRT)
    ground.meadow(tone)
    ground.texture(ROUTE)
    ground.clover(CLOVER)
    for index, bed in enumerate(LITTER_BEDS):
        ground.earth(*bed, FOREST_FLOOR, SEED + 100 + index * 7, base=1)
    ground.trails(TRAILS)
    ground.ruts(ROAD, 9)
    ground.ruts(EAST_ROAD, 8)
    ground.ruts(EAST_BRANCH, 8)
    ground.stepping_stones(GATE_PATH, 340, 700)
    ground.litter(tuple((x + 14, y + 4, 60, 26, 30) for frame, x, y in PLACEMENTS
                        if frame.startswith(("oak", "beech"))))
    ground.flowers(FLOWERS)
    ground.scatter(170)
    rng = random.Random(SEED + 3)
    ground.lighten([(cx + rng.uniform(-150, 150), cy + rng.uniform(-90, 90), rng.uniform(12, 30), rng.uniform(7, 15))
                    for cx, cy in ROUTE for _ in range(5)], gain=(1.09, 1.08, 1.0))
    ground.shade(common.shadow_mask(PLACEMENTS, SOFT, FOOTPRINTS, CANOPIES, SEED))
    return ground.img


def main():
    spec = {"id": "eldoria-outskirts", "title": "Orla do Bosque", "export": "eldoriaOutskirtsMap",
            "generator": "eldoria_outskirts.py", "route": ROUTE, "spawns": SPAWNS}
    common.write(spec, build_frames(), PLACEMENTS, SOFT, FOOTPRINTS, build_ground)


if __name__ == "__main__":
    main()
