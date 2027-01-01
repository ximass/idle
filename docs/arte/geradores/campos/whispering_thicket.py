#!/usr/bin/env python3
"""Gera o mapa do Matagal Sussurrante: `ground.png`, `props.png` e `apps/web/src/field/maps/whispering-thicket.ts`.

Mata fechada de árvores retorcidas, raízes, teias e cogumelos, com clareiras estreitas de folhas secas sob luz filtrada.
Só a biblioteca padrão; a semente é fixa e a saída é idêntica a cada execução. Uso, a partir da raiz:

    python3 docs/arte/geradores/campos/whispering_thicket.py
"""
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import props  # noqa: E402
import eldoria_common as common  # noqa: E402
import eldoria_props as eldoria  # noqa: E402
from eldoria_props import CAP_GLOW, CAP_RED, CAP_TAN, LEAF_DEEP  # noqa: E402
from pixel import joined, ramp, walked  # noqa: E402
from props import LEAF, PINE  # noqa: E402

SEED = 20270114
GRASS = ramp("#0e1b1b #142724 #1b342b #244232 #2e5137 #3a613d #487143 #5e874b")
EARTH = ramp("#241f18 #383020 #4b4027 #5e5030 #73623a #8a7646 #a18c57")
GROUND_WEB = ramp("#4f6660 #7d948a")

# Clareiras, em ordem de percurso (sentido horário).
ROUTE = ((504, 262), (792, 340), (1066, 250), (1292, 468), (778, 768), (268, 488))

SPAWNS = (
    (150, 142), (384, 130), (648, 130), (752, 120), (868, 132), (1108, 146), (1226, 128), (1394, 152),
    (108, 306), (1428, 314), (120, 505), (1416, 505), (104, 700), (1392, 712), (196, 934), (380, 924), (500, 938),
    (790, 940), (1054, 934), (1190, 930), (1374, 930), (322, 372), (1214, 372), (330, 660), (1176, 668),
    (498, 448), (664, 448), (768, 352), (858, 532), (768, 668), (930, 626),
)


# Meia largura e meia altura da base sólida de cada quadro; quadros ausentes não bloqueiam.
FOOTPRINTS = {
    "oak-great": (36, 15), "oak-broad": (28, 13), "oak-light": (22, 11), "pine-tall": (21, 11),
    "whisper-tree": (48, 18), "gnarled-bent": (27, 13), "tree-dead": (19, 10),
    "thicket-wide": (68, 19), "thicket-small": (50, 16), "bush-dark": (23, 11),
    "root-arch": (52, 11), "root-arch-small": (36, 9), "root-knot": (28, 12), "root-knot-low": (32, 12),
    "web-span": (44, 9), "web-span-small": (32, 8), "egg-nest": (32, 12),
    "shroom-red": (24, 11), "shroom-tan": (20, 10), "shroom-glow": (20, 10), "shroom-glow-tall": (14, 8),
    "stump": (19, 10), "log": (48, 14), "rock-cluster": (27, 13),
    "camp-tent": (46, 15), "camp-crates": (24, 11),
}

CANOPIES = {
    "oak-great": 68, "oak-broad": 54, "oak-light": 44, "pine-tall": 36, "whisper-tree": 80, "gnarled-bent": 50,
    "thicket-wide": 80, "thicket-small": 62,
}

# (quadro, x, y) com (x, y) no centro da base no chão.
PLACEMENTS = (
    # Parede de mata ao norte.
    ("thicket-wide", 30, 40), ("thicket-small", 150, 30), ("thicket-wide", 274, 38), ("thicket-small", 408, 26),
    ("thicket-wide", 530, 36), ("thicket-small", 660, 24), ("thicket-wide", 786, 30), ("thicket-small", 916, 22),
    ("thicket-wide", 1046, 40), ("thicket-small", 1180, 26), ("thicket-wide", 1310, 36), ("thicket-small", 1440, 30),
    ("oak-broad", 66, 104), ("root-arch", 228, 106), ("oak-great", 372, 98), ("web-span-small", 516, 90),
    ("pine-tall", 592, 80), ("oak-light", 698, 60), ("gnarled-bent", 822, 92), ("shroom-tan", 912, 72),
    ("oak-great", 990, 100), ("web-span", 1130, 96), ("pine-tall", 1292, 102), ("oak-broad", 1466, 108),
    ("shroom-red", 296, 126), ("shroom-glow", 1352, 118), ("log", 678, 104),
    # Borda oeste.
    ("pine-tall", 34, 210), ("thicket-small", 14, 300), ("root-knot", 92, 228), ("oak-light", 50, 400),
    ("shroom-glow", 76, 404), ("thicket-wide", 28, 500), ("oak-great", 30, 614), ("web-span-small", 76, 676),
    ("thicket-small", 8, 748), ("gnarled-bent", 52, 838), ("shroom-red", 108, 880), ("oak-broad", 40, 950),
    ("root-arch-small", 102, 792),
    # Borda leste.
    ("oak-broad", 1496, 218), ("shroom-tan", 1440, 226), ("thicket-small", 1528, 322), ("gnarled-bent", 1516, 430),
    ("web-span-small", 1496, 376), ("thicket-wide", 1532, 530), ("pine-tall", 1500, 640), ("shroom-glow-tall", 1448, 666),
    ("oak-great", 1478, 848), ("root-arch-small", 1450, 690), ("thicket-small", 1524, 930), ("oak-light", 1436, 972),
    # Parede de mata ao sul.
    ("thicket-wide", 90, 1022), ("shroom-tan", 218, 992), ("thicket-small", 330, 1024), ("web-span", 456, 1006),
    ("thicket-wide", 590, 1024), ("root-arch", 724, 1010), ("thicket-small", 862, 1024), ("shroom-red", 952, 992),
    ("thicket-wide", 1090, 1024), ("egg-nest", 1212, 988), ("thicket-small", 1316, 1024), ("root-knot-low", 1408, 1010),
    # Miolo: a Árvore Sussurrante, teias, raízes e cogumelos.
    ("whisper-tree", 756, 608), ("root-arch-small", 648, 584), ("root-knot", 862, 578), ("shroom-glow", 682, 514),
    ("shroom-glow-tall", 846, 500), ("web-span-small", 892, 494), ("bush-dark", 620, 478),
    ("oak-broad", 508, 576), ("web-span", 534, 494), ("root-arch", 236, 742), ("shroom-red", 470, 514),
    ("thicket-small", 214, 794), ("egg-nest", 240, 322), ("root-knot-low", 164, 300), ("shroom-tan", 318, 800),
    ("camp-tent", 1002, 556), ("camp-crates", 1060, 552), ("stump", 942, 548), ("oak-light", 1270, 880),
    ("log", 1038, 468), ("bush-dark", 1318, 796), ("gnarled-bent", 1354, 752), ("shroom-red", 1224, 788),
    ("tree-dead", 1350, 306), ("root-arch-small", 1284, 192), ("shroom-glow", 934, 594),
    # Entre as clareiras.
    ("bush-dark", 112, 640), ("root-knot", 1284, 702), ("bush-dark", 556, 112), ("bush-dark", 934, 906),
    ("bush-dark", 612, 904), ("root-knot-low", 1072, 92), ("shroom-glow-tall", 600, 122), ("rock-cluster", 932, 126), ("shroom-tan", 550, 902), ("web-span-small", 1016, 900),
    ("rock-cluster", 880, 598), ("rock-cluster", 1196, 866),
    # Cantos de fora do circuito.
    ("gnarled-bent", 232, 236), ("oak-broad", 1296, 252),
)

# Samambaias, capins e cogumelos miúdos: enfeites sem colisão.
SOFT = (
    ("tallgrass-fern", 130, 120), ("tallgrass-fern-small", 196, 148), ("flowers-shroom-tan", 440, 112),
    ("tallgrass-fern", 562, 122), ("tallgrass-fern-small", 870, 114), ("flowers-shroom-glow", 1090, 122),
    ("tallgrass-fern", 1192, 110), ("flowers-shroom-red", 1418, 130), ("tallgrass-fern-small", 104, 250),
    ("flowers-shroom-tan", 122, 356), ("tallgrass-fern", 118, 444), ("flowers-shroom-glow", 124, 640),
    ("tallgrass-fern", 140, 862), ("flowers-shroom-red", 272, 962), ("tallgrass-fern-small", 366, 972),
    ("flowers-shroom-tan", 648, 974), ("tallgrass-fern", 896, 966), ("flowers-shroom-glow", 1156, 972),
    ("tallgrass-fern-small", 1270, 958), ("tallgrass-fern", 1398, 880), ("flowers-shroom-tan", 1428, 612),
    ("tallgrass-fern", 1440, 470), ("tallgrass-fern-small", 1452, 250), ("flowers-shroom-red", 1330, 130),
    # Miolo.
    ("tallgrass-fern", 278, 478), ("flowers-shroom-glow", 298, 560), ("tallgrass-fern-small", 366, 592),
    ("tallgrass-wide", 440, 596), ("flowers-shroom-tan", 484, 548), ("tallgrass-fern", 584, 560),
    ("flowers-shroom-red", 586, 616), ("tallgrass-fern-small", 606, 516), ("flowers-shroom-glow", 714, 620),
    ("tallgrass-fern", 682, 640), ("tallgrass-fern", 836, 620), ("flowers-shroom-tan", 800, 628),
    ("tallgrass-fern-small", 908, 552), ("tallgrass-wide", 892, 624), ("flowers-shroom-red", 990, 596),
    ("tallgrass-fern", 1146, 624), ("flowers-shroom-tan", 1246, 590), ("tallgrass-fern-small", 1290, 462),
    ("tallgrass-wide", 1376, 620), ("tallgrass-fern", 236, 448), ("flowers-shroom-glow", 912, 440),
    ("tallgrass-wide", 214, 604), ("tallgrass-fern-small", 1150, 452), ("tallgrass-fern", 996, 462),
    # Sub-bosque entre as clareiras e as bordas.
    ("tallgrass-fern", 182, 204), ("tallgrass-fern-small", 230, 164), ("tallgrass-fern", 562, 176),
    ("tallgrass-wide", 500, 250), ("tallgrass-fern", 946, 150), ("tallgrass-fern-small", 1004, 240),
    ("tallgrass-fern", 1376, 232), ("tallgrass-fern-small", 1356, 290), ("tallgrass-fern", 158, 298),
    ("flowers-shroom-tan", 1384, 392), ("tallgrass-fern", 1360, 436), ("tallgrass-fern", 150, 396),
    ("tallgrass-fern", 188, 892), ("tallgrass-fern-small", 420, 884), ("tallgrass-fern", 512, 906),
    ("flowers-shroom-glow", 600, 894), ("tallgrass-fern", 668, 900), ("tallgrass-fern-small", 884, 912),
    ("tallgrass-fern", 1052, 862), ("flowers-shroom-red", 1096, 916), ("tallgrass-fern-small", 1180, 896),
    ("tallgrass-fern", 1346, 884), ("tallgrass-fern", 172, 760), ("tallgrass-fern-small", 1386, 768),
    # Junto às clareiras.
    ("tallgrass-fern-small", 520, 232), ("tallgrass-wide", 962, 214), ("flowers-shroom-tan", 540, 396),
    ("tallgrass-fern", 978, 404), ("tallgrass-fern-small", 566, 812), ("flowers-shroom-red", 1020, 830),
    ("tallgrass-wide", 556, 700), ("flowers-shroom-glow", 1026, 720),
)

# Picadas entre as clareiras, serpenteando em volta da linha pisada, com um desvio até o acampamento.
LEGS = walked(ROUTE, SEED + 40, sway=9, bend=9, limit=12)
CAMP_PATH = (LEGS[3][0], (1180, 522), (1082, 606), (962, 628), (862, 690), LEGS[4][0])
ROOT_PATH = (LEGS[1][0], (718, 420), (690, 520), (700, 640), (744, 706), LEGS[4][0])
TRAILS = ((joined(*LEGS), 15), (CAMP_PATH, 9), (ROOT_PATH, 9))

# Clareiras de folhas secas: (cx, cy, rx, ry), um pouco diferentes entre si.
FLOORS = (
    (504, 270, 156, 92), (792, 348, 146, 88), (1066, 258, 150, 90), (1292, 478, 150, 94), (778, 776, 158, 88),
    (268, 496, 150, 94),
)


# Folhagem rasteira que fecha os vãos fora das clareiras: (cx, cy, rx, ry).
UNDERGROWTH = (
    (180, 190, 80, 34), (610, 150, 60, 36), (930, 150, 60, 34), (1380, 220, 50, 50), (150, 340, 50, 46),
    (560, 460, 80, 40), (660, 560, 90, 40), (910, 480, 60, 50), (1150, 626, 60, 30), (1390, 350, 50, 46),
    (170, 660, 60, 30), (590, 626, 50, 36), (960, 616, 50, 30), (180, 880, 80, 40), (500, 896, 70, 34),
    (640, 910, 70, 30), (1010, 910, 80, 34), (1360, 880, 70, 40), (110, 760, 40, 50), (1420, 760, 40, 50),
    # Cantos de fora do circuito.
    (300, 250, 70, 34), (1236, 250, 70, 34), (1250, 780, 70, 34), (300, 772, 70, 34),
)


# Teias esticadas rente ao chão, só fora das clareiras: (x, y, raio).
FLAT_WEBS = ((140, 196, 34), (556, 160, 26), (1376, 196, 36), (366, 850, 30), (596, 540, 38), (1346, 196, 30),
             (158, 936, 40), (1008, 952, 28), (1410, 790, 26))

# Brilho dos cogumelos: (x, y, rx, ry).
GLOWS = tuple((x, y - 4, 40 if f == "shroom-glow" else 30, 19 if f == "shroom-glow" else 14)
              for f, x, y in PLACEMENTS if f.startswith("shroom-glow")) \
    + tuple((x, y - 2, 20, 10) for f, x, y in SOFT if f == "flowers-shroom-glow")


def build_frames():
    return {
        # Os seis primeiros nomes também preenchem a mata além das bordas, na cena.
        "oak-great": eldoria.gnarled_tree(503, LEAF_DEEP, 68, 146, 34, lean=-6),
        "oak-broad": eldoria.gnarled_tree(509, LEAF, 54, 126, 26, lean=9),
        "oak-light": eldoria.gnarled_tree(521, PINE, 44, 116, 20, lean=-11),
        "pine-tall": eldoria.gnarled_tree(523, PINE, 36, 140, 18, lean=7),
        "thicket-wide": props.thicket(541, 78, 102, LEAF_DEEP),
        "thicket-small": props.thicket(547, 58, 84, PINE),
        # Árvores que só aparecem dentro do mapa.
        "whisper-tree": eldoria.gnarled_tree(557, LEAF_DEEP, 80, 176, 50, lean=4, hollow=True),
        "gnarled-bent": eldoria.gnarled_tree(563, LEAF_DEEP, 50, 122, 24, lean=17),
        "tree-dead": props.dead_tree(569),
        "bush-dark": props.bush(577, PINE, 24, 18),
        "root-arch": eldoria.root_arch(587, 56, 24),
        "root-arch-small": eldoria.root_arch(593, 38, 17, flip=True),
        "root-knot": eldoria.broken_stump(599, 24, 34),
        "root-knot-low": eldoria.broken_stump(603, 30, 18),
        "web-span": eldoria.web_span(601, 40, 72),
        "web-span-small": eldoria.web_span(607, 29, 54),
        "egg-nest": eldoria.egg_nest(613),
        "shroom-red": eldoria.shrooms(617, ((-12, 7, 12, 25), (9, 3, 17, 33), (-9, 0, 9, 13), (21, 0, 7, 10)), CAP_RED),
        "shroom-tan": eldoria.shrooms(619, ((8, 6, 10, 26), (-8, 2, 14, 21), (13, 0, 8, 12)), CAP_TAN),
        "shroom-glow": eldoria.shrooms(631, ((-9, 5, 11, 22), (10, 3, 13, 27), (-4, 0, 7, 10)), CAP_GLOW),
        "shroom-glow-tall": eldoria.shrooms(641, ((2, 4, 9, 34), (-8, 0, 7, 19)), CAP_GLOW),
        "stump": props.stump(643),
        "log": props.log(647),
        "rock-cluster": props.rocks(653, ((-10, 5, 17, 22), (13, 2, 14, 18), (-1, 0, 9, 12)), 44),
        "camp-tent": eldoria.torn_tent(659),
        "camp-crates": eldoria.crates(661),
        "tallgrass-fern": eldoria.fern(673, 26, level=3),
        "tallgrass-fern-small": eldoria.fern(677, 18),
        "tallgrass-wide": props.tall_grass(683, 26, 19, 36),
        "flowers-shroom-tan": eldoria.small_shrooms(691, CAP_TAN, 4, 22),
        "flowers-shroom-red": eldoria.small_shrooms(701, CAP_RED, 3, 18),
        "flowers-shroom-glow": eldoria.small_shrooms(709, CAP_GLOW, 5, 26),
    }


def tone(x, y):
    """Penumbra por toda parte; a relva em volta das clareiras recebe um pouco mais de luz."""
    near = common.inside_clearing(x, y, ROUTE, 230, 160)
    light = 0.9 * max(0.0, min(1.0, (1.4 - near) / 0.7))
    edge = min(x, y * 1.2, common.WIDTH - x, (common.HEIGHT - y) * 1.3)
    return light - 0.55 - (max(0.0, 1 - edge / 230) ** 1.3) * 2.0


def flat_web(ground, cx, cy, radius, seed):
    rng = random.Random(seed)
    spokes = 8
    rim = []
    for i in range(spokes):
        a = math.tau * i / spokes + rng.uniform(-0.2, 0.2)
        r = radius * rng.uniform(0.75, 1.15)
        rim.append((cx + math.cos(a) * r, cy + math.sin(a) * r * 0.62))
    for px, py in rim:
        ground.img.line(cx, cy, px, py, GROUND_WEB[0])
    for t in (0.3, 0.52, 0.74):
        nodes = [(cx + (px - cx) * t, cy + (py - cy) * t) for px, py in rim]
        for i, a in enumerate(nodes):
            b = nodes[(i + 1) % spokes]
            mid = (cx + ((a[0] + b[0]) / 2 - cx) * 0.84, cy + ((a[1] + b[1]) / 2 - cy) * 0.84)
            tone_index = GROUND_WEB[1 if a[0] < cx and a[1] < cy + 2 else 0]
            ground.img.line(a[0], a[1], mid[0], mid[1], tone_index)
            ground.img.line(mid[0], mid[1], b[0], b[1], tone_index)


def build_ground(_solid):
    ground = common.EldoriaGround(SEED, GRASS, EARTH)
    ground.meadow(tone)
    ground.texture(ROUTE)
    for index, floor in enumerate(FLOORS):
        ground.earth(*floor, EARTH, SEED + 200 + index * 7, base=3)
    ground.clover(UNDERGROWTH)
    ground.trails(TRAILS)
    rng = random.Random(SEED + 3)
    for cx, cy, rx, ry in FLOORS:
        for _ in range(34):
            a, r = rng.uniform(0, math.tau), rng.uniform(0.78, 1.15)
            x, y = int(cx + math.cos(a) * rx * r), int(cy + math.sin(a) * ry * r)
            ground.tuft(x, y, rng.choice((3, 4, 4)), rng.choice((0, 1, 2, 4)))
    ground.litter(tuple((x + 14, y + 4, 66, 28, 34) for frame, x, y in PLACEMENTS
                        if frame.startswith(("oak", "gnarled", "whisper"))))
    for index, (x, y, radius) in enumerate(FLAT_WEBS):
        flat_web(ground, x, y, radius, SEED + 300 + index)
    ground.scatter(120)
    # Luz filtrada: feixes pequenos, juntos nas clareiras e raros na mata.
    ground.lighten([(cx - 14, cy - 12, rx * 0.62, ry * 0.62) for cx, cy, rx, ry in FLOORS], gain=(1.09, 1.08, 1.0))
    spots = []
    for cx, cy, rx, ry in FLOORS:
        for _ in range(2):
            sx, sy = cx + rng.uniform(-0.8, 0.8) * rx, cy + rng.uniform(-0.7, 0.7) * ry
            spots += [(sx + rng.uniform(-26, 26), sy + rng.uniform(-14, 14), rng.uniform(9, 22), rng.uniform(5, 12))
                      for _ in range(3)]
    spots += [(rng.uniform(80, 1450), rng.uniform(100, 930), rng.uniform(7, 16), rng.uniform(4, 9)) for _ in range(120)]
    ground.lighten(spots, gain=(1.17, 1.15, 1.0))
    ground.lighten(GLOWS, gain=(0.95, 1.2, 1.22))
    ground.shade(common.shadow_mask(PLACEMENTS, SOFT, FOOTPRINTS, CANOPIES, SEED))
    return ground.img


def main():
    spec = {"id": "whispering-thicket", "title": "Matagal Sussurrante", "export": "whisperingThicketMap",
            "generator": "whispering_thicket.py", "route": ROUTE, "spawns": SPAWNS}
    common.write(spec, build_frames(), PLACEMENTS, SOFT, FOOTPRINTS, build_ground)


if __name__ == "__main__":
    main()
