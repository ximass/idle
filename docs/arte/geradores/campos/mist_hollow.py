#!/usr/bin/env python3
"""Gera o mapa do Vale das Brumas: `ground.png`, `props.png` e `apps/web/src/field/maps/mist-hollow.ts`.

Vale úmido em verde acinzentado, com ruínas, túmulos, árvores secas, poças rasas e névoa baixa pintada no chão.
Só a biblioteca padrão; a semente é fixa. Uso, a partir da raiz:

    python3 docs/arte/geradores/campos/mist_hollow.py
"""
import math
import random

import ruins_kit as kit  # primeiro: põe a pasta do gerador no caminho de importação
import props
from pixel import hash2, joined, pick, ramp, value_noise, walked

WIDTH, HEIGHT, SEED = 1536, 1024, 20270107

TURF = ramp("#1b282a #2a3c3e #3c5250 #4f6660 #62796e #718878 #819684 #93a692")
MUD = ramp("#283032 #38423f #4a554e #5b665a #6c7566 #7e8472")
WATER = ramp("#0b171e #112630 #19363f #26494f #3a6366 #5a8684 #9cbab2")
STONE = ramp("#171e22 #2c363a #465255 #606d6d #7e8a86 #9fa9a1 #c3cbbd")
WOOD = ramp("#121212 #202122 #313333 #454846 #5d605b #7a7d74 #9da094")
GROVE = ramp("#081214 #0f2023 #172f2f #21403b #2e5247 #3f6653 #567c62 #6f9174")
VIOLET = ramp("#24163c #43296c #6f4aa8 #a47ed8 #dcc6f6")
PALE = ramp("#7f9690 #b4c6bc #e2ebdd")
DARK = ramp("#0b1012")[0]

MIST = (146, 170, 172)

ROUTE = ((510, 346), (1052, 292), (1280, 494), (1028, 724), (524, 706), (266, 572))

SPAWNS = (
    (150, 160), (330, 92), (440, 112), (862, 132), (1214, 132), (1385, 150), (704, 132), (768, 200),
    (108, 262), (86, 505), (104, 660), (96, 806), (1400, 282), (1440, 396), (1440, 660), (1452, 610), (1396, 870),
    (1196, 912), (880, 946), (770, 944), (690, 930), (380, 912), (310, 892),
    (300, 300), (1236, 310), (346, 742), (1208, 726), (704, 470), (768, 330), (876, 420),
    (704, 618), (170, 392), (860, 630), (768, 690),
)


# Meia largura e meia altura da base sólida de cada quadro; os enfeites não entram aqui.
FOOTPRINTS = {
    "crypt": (62, 22), "arch": (44, 12), "wall-long": (48, 12), "wall-low": (34, 11), "wall-corner": (34, 13),
    "column-tall": (13, 7), "column-broken": (14, 7), "statue": (19, 9), "lantern": (9, 5),
    "grave-round": (12, 6), "grave-moss": (13, 6), "grave-cross": (10, 5), "grave-wood": (9, 5),
    "grave-ring": (11, 6), "grave-broken": (13, 6), "grave-obelisk": (12, 6), "tomb-slab": (30, 12),
    "fence-iron": (38, 7), "fence-bent": (34, 7), "stump": (17, 9),
    "rock-a": (27, 13), "rock-b": (21, 11), "rock-c": (16, 9),
    "tree-a": (18, 9), "tree-b": (20, 10), "tree-c": (15, 8), "tree-d": (22, 10), "tree-e": (14, 8),
    "thicket-wide": (70, 18), "thicket-small": (48, 15), "thicket-bare": (56, 16),
    "thicket-tall": (50, 15), "thicket-low": (62, 15),
}

PLACEMENTS = (
    # Borda norte: mata fechada e árvores secas em fileiras desencontradas.
    ("thicket-low", 66, 70), ("tree-d", 172, 112), ("thicket-small", 258, 58), ("tree-a", 392, 96),
    ("thicket-bare", 462, 58), ("thicket-low", 610, 50), ("tree-c", 668, 98), ("thicket-low", 738, 46),
    ("thicket-bare", 862, 58), ("tree-b", 1040, 100), ("thicket-low", 1106, 52), ("thicket-small", 1240, 62),
    ("tree-e", 1316, 98), ("thicket-wide", 1438, 72), ("tree-a", 1508, 156), ("grave-obelisk", 800, 90),
    ("rock-b", 952, 88), ("thicket-low", 158, 28), ("thicket-small", 350, 26), ("thicket-wide", 520, 20),
    ("thicket-small", 990, 30), ("thicket-small", 1360, 26),
    # Borda oeste.
    ("thicket-tall", 22, 156), ("tree-b", 66, 250), ("thicket-bare", 16, 342), ("rock-a", 66, 392),
    ("thicket-small", 10, 470), ("tree-e", 58, 532), ("thicket-tall", 20, 618), ("tree-c", 56, 716),
    ("thicket-bare", 26, 768), ("thicket-low", 8, 1000),
    # Borda leste.
    ("thicket-tall", 1522, 260), ("tree-d", 1470, 356), ("thicket-bare", 1520, 448), ("column-broken", 1470, 478),
    ("thicket-small", 1528, 544), ("tree-c", 1476, 674), ("thicket-tall", 1524, 740), ("tree-a", 1486, 836),
    ("thicket-low", 1494, 958), ("rock-b", 1424, 776),
    # Borda sul.
    ("thicket-wide", 330, 1022), ("tree-e", 432, 1004), ("thicket-tall", 520, 1024), ("rock-c", 626, 992),
    ("thicket-bare", 702, 1022), ("thicket-small", 850, 1024), ("tree-c", 896, 978), ("thicket-wide", 1010, 1024),
    ("tree-b", 1152, 1006), ("thicket-small", 1232, 1023), ("thicket-bare", 1348, 1024), ("rock-a", 1276, 968),
    # Capela e cripta no centro.
    ("crypt", 768, 540), ("column-tall", 674, 534), ("column-broken", 864, 544), ("lantern", 712, 566),
    ("lantern", 826, 566), ("wall-low", 650, 492), ("wall-corner", 890, 494), ("tree-d", 1300, 270),
    # Muro caído a oeste.
    ("wall-long", 222, 326), ("wall-corner", 138, 342), ("column-tall", 470, 510), ("rock-c", 548, 508),
    ("grave-moss", 520, 534),
    # Cemitério a leste.
    ("fence-iron", 1050, 468), ("fence-bent", 1330, 662), ("tree-b", 1338, 756), ("grave-round", 1076, 516),
    ("grave-cross", 1262, 712), ("grave-broken", 1290, 676), ("grave-ring", 1322, 704), ("grave-wood", 1226, 750),
    ("grave-moss", 1262, 780), ("tomb-slab", 1060, 560), ("grave-round", 1216, 690), ("statue", 1362, 330),
    # Arco ao norte e lápides entre clareiras.
    ("arch", 540, 150), ("tree-c", 250, 250), ("grave-cross", 596, 186),
    ("grave-ring", 948, 124), ("grave-broken", 1002, 122), ("tree-e", 922, 108),
    ("grave-wood", 190, 150), ("grave-round", 228, 134), ("grave-moss", 1394, 236), ("grave-cross", 1340, 180),
    # Árvore seca ao lado da capela.
    ("tree-c", 920, 472),
    # Sul.
    ("wall-low", 560, 908), ("grave-ring", 622, 932), ("tree-a", 238, 794), ("grave-broken", 304, 776),
    ("statue", 1152, 884), ("wall-corner", 978, 906), ("grave-cross", 912, 912), ("grave-round", 1050, 908),
    ("stump", 204, 842), ("rock-a", 262, 932), ("grave-wood", 128, 786), ("column-broken", 1384, 818),
)

# Enfeites sem colisão: juncos, capins, flores pálidas e ossos.
SOFT = (
    ("tallgrass-reed", 188, 902), ("tallgrass-reed", 92, 958), ("tallgrass-grey", 222, 966),
    ("tallgrass-reed", 1058, 936), ("tallgrass-grey", 1132, 900), ("tallgrass-reed", 606, 156),
    ("tallgrass-grey", 660, 140), ("tallgrass-reed", 1032, 158), ("tallgrass-grey", 1412, 318),
    ("tallgrass-reed", 1420, 716), ("tallgrass-grey", 122, 318), ("tallgrass-reed", 110, 478),
    ("tallgrass-grey", 452, 870), ("tallgrass-reed", 626, 560), ("tallgrass-grey", 920, 560),
    ("tallgrass-grey", 300, 504), ("tallgrass-grey", 1210, 790), ("tallgrass-reed", 1150, 160),
    ("tallgrass-grey", 1270, 146), ("tallgrass-reed", 470, 172), ("tallgrass-grey", 76, 846),
    ("tallgrass-grey", 1300, 940), ("tallgrass-reed", 792, 958), ("tallgrass-grey", 1452, 594),
    ("flowers-pale", 686, 578), ("flowers-pale", 856, 574), ("flowers-pale", 1248, 732),
    ("flowers-pale", 1062, 504), ("flowers-pale", 250, 270), ("flowers-pale", 210, 540),
    ("flowers-pale", 946, 892), ("flowers-pale", 176, 196), ("flowers-pale", 1318, 242),
    ("flowers-pale", 560, 884), ("tallgrass-bones", 424, 536), ("tallgrass-bones", 1384, 708),
    ("tallgrass-bones", 110, 690), ("tallgrass-bones", 1426, 866),
)

# Poças rasas: (cx, cy, rx, ry).
POOLS = (
    (150, 920, 112, 56), (232, 892, 52, 28), (1096, 932, 82, 40), (1032, 954, 44, 24), (590, 116, 44, 20),
    (1134, 112, 54, 24), (390, 858, 34, 18), (590, 532, 40, 20), (1446, 330, 26, 40), (56, 440, 40, 22),
)

# Estrada velha: (pontos, meia largura).
# O circuito segue a estrada velha por baixo (clareiras do sul e do oeste) e uma única picada por cima; não há dois
# caminhos entre as mesmas clareiras. Os dois serpenteiam em volta da linha pisada.
LEGS = walked(ROUTE, SEED + 40, sway=7, bend=8, limit=10)
_WEST, _SOUTHWEST, _SOUTHEAST = LEGS[5][0], LEGS[4][0], LEGS[3][0]
ROADS = (
    (joined(((-30, 566), (64, 572), (168, 556), _WEST), tuple(reversed(joined(LEGS[3], LEGS[4]))),
            (_SOUTHEAST, (1132, 736), (1250, 712), (1392, 662), (1570, 642))), 19),
    (((770, 582), (762, 644), (778, 714), (756, 812), (782, 900), (762, 1060)), 14),
    (((LEGS[0][0]), (532, 268), (540, 196), (512, 100), (530, -30)), 11),
)

# Picada de lama sem lajes: do oeste, pelas clareiras de cima, até o sudeste.
TRACKS = (joined(LEGS[5], LEGS[0], LEGS[1], LEGS[2]),)

GRAVE_MOUNDS = tuple((x, y + 9, 13, 8) for frame, x, y in PLACEMENTS if frame.startswith("grave"))


# --- objetos -----------------------------------------------------------------


def block(img, x, y, w, h, rng, top=4):
    img.poly(((x, y), (x + w, y), (x + w, y + top), (x, y + top)), STONE[5])
    img.poly(((x, y + top), (x + w, y + top), (x + w, y + top + h), (x, y + top + h)), STONE[3])
    img.line(x, y, x + w - 1, y, STONE[6])
    img.line(x, y + top, x, y + top + h - 1, STONE[4])
    img.poly(((x + w - 3, y + 1), (x + w, y + 1), (x + w, y + top + h), (x + w - 3, y + top + h)), STONE[2])
    img.line(x, y + top + h - 1, x + w - 1, y + top + h - 1, STONE[1])
    for _ in range(int(w * h / 26)):
        px, py = x + rng.randrange(2, max(3, w - 3)), y + top + rng.randrange(2, max(3, h - 1))
        img.set(px, py, STONE[2])
        img.set(px + 1, py, STONE[2 + 2 * (rng.random() < 0.5)])


def creeper(img, rng, x, y, length, spread):
    """Hera murcha que só cresce sobre o que já existe."""
    for i in range(length):
        px = int(x + math.sin(i / 4.0) * spread + rng.uniform(-2, 2))
        if img.get(px, y + i):
            t = rng.choice((3, 4, 4, 5))
            img.stamp((".a.", "aab", ".b."), px - 1, y + i - 1, {"a": GROVE[t], "b": GROVE[t - 2]})


def wall(seed, half, profile):
    """Pano de muro arruinado: blocos de larguras diferentes, alto irregular e pedras caídas.

    `profile`: alturas (em fiadas) em pontos igualmente espaçados da esquerda para a direita.
    """
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def rows_at(px):
        t = (px - (x - half)) / (half * 2) * (len(profile) - 1)
        i = max(0, min(len(profile) - 2, int(t)))
        return profile[i] + (profile[i + 1] - profile[i]) * (t - i)

    def draw(layer):
        for row in range(int(max(profile)) + 1):
            px = x - half + (rng.randrange(0, 7) if row % 2 else 0)
            while px < x + half - 5:
                w = min(rng.choice((9, 12, 15, 19)), x + half - px)
                if rows_at(px + w / 2) >= row + rng.uniform(0.3, 0.9):
                    top = base - 13 - row * 9 + (rng.randrange(-1, 2) if row else 0)
                    block(layer, int(px), top, int(w), 7 if row else 10, rng, top=2 if rows_at(px + w / 2) > row + 1.6 else 4)
                px += w

    kit.layered(img, DARK, draw)
    peak = int(max(profile) * 9 + 8)
    for dx in (-half * 0.55, half * 0.3):
        creeper(img, rng, x + dx, base - peak, peak, 4)
    for dx, size in ((-half - 5, 9), (half + 4, 8), (rng.uniform(-half, half) * 0.6, 6)):
        kit.layered(img, DARK, lambda l, dx=dx, size=size: kit.rock_shape(l, x + dx, base, size + 1, size + 2, rng, STONE))
    kit.moss(img, rng, x, base - 6, half, 6, int(half / 3), GROVE)
    kit.blades(img, rng, x - half * 0.7, base, 12, 10, 11, GROVE[2:])
    return kit.framed(img, x, DARK)


def column(seed, height):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    kit.layered(img, DARK, lambda l: block(l, x - 14, base - 11, 28, 6, rng, top=5))

    def shaft(layer):
        for px in range(x - 8, x + 8):
            u = (px - x + 0.5) / 8
            level = 5 if u < -0.55 else 4 if u < -0.1 else 3 if u < 0.45 else 2
            jag = 3 if px < x - 3 else 0 if px < x + 2 else 7
            layer.line(px, base - height + jag + int(hash2(px, 3, seed) * 3), px, base - 8, STONE[level])
        for px in (x - 4, x + 1, x + 5):
            layer.line(px, base - height + 14, px, base - 11, STONE[2])
        layer.line(x - 8, base - height // 2, x + 7, base - height // 2 + 2, STONE[1])

    kit.layered(img, DARK, shaft)
    if height > 60:
        kit.layered(img, DARK, lambda l: block(l, x - 11, base - height - 4, 22, 4, rng, top=4))
    creeper(img, rng, x - 3, base - height + 8, height - 12, 5)
    return kit.framed(img, x, DARK)


def arch(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def draw(layer):
        for side, rows in ((-1, 7), (1, 7)):
            left = x + side * 30 - 9
            for row in range(rows):
                block(layer, left + rng.randrange(-1, 2), base - 13 - row * 10, 18, 7, rng, top=3)
            block(layer, left - 2, base - 82, 22, 4, rng, top=4)
        for i in range(9):
            if i in (6,):
                continue
            a0, a1 = math.pi + i * math.pi / 9, math.pi + (i + 0.94) * math.pi / 9
            quad = [(x + math.cos(a) * r, base - 80 + math.sin(a) * r * 0.92)
                    for a, r in ((a0, 40), (a1, 40), (a1, 22), (a0, 22))]
            layer.poly(quad, STONE[4 if i < 5 else 3])
            layer.line(*quad[0], *quad[1], STONE[6])
            layer.line(*quad[1], *quad[2], STONE[1])

    kit.layered(img, DARK, draw)
    creeper(img, rng, x - 32, base - 122, 108, 4)
    creeper(img, rng, x - 14, base - 120, 24, 6)
    creeper(img, rng, x + 34, base - 80, 40, 3)
    for dx, w in ((44, 11), (57, 7), (-46, 7)):
        kit.layered(img, DARK, lambda l, dx=dx, w=w: kit.rock_shape(l, x + dx, base, w, w + 2, rng, STONE))
    return kit.framed(img, x, DARK)


def crypt(seed):
    """Entrada de cripta: frontão de pedra, porta escura e brilho violeta."""
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def body(layer):
        for row in range(7):
            shift = 0 if row % 2 else 7
            px = x - 52 + shift - 7
            while px < x + 48:
                left = max(x - 52, px)
                w = min(14 - (left - px), x + 52 - left)
                if w > 3:
                    block(layer, left, base - 22 - row * 11, w, 8, rng, top=3)
                px += 15
        for side in (-1, 1):
            for row in range(8):
                block(layer, x + side * 54 - 8, base - 20 - row * 11, 16, 8, rng, top=3)
            block(layer, x + side * 54 - 10, base - 110, 20, 5, rng, top=5)

    kit.layered(img, DARK, body)

    def roof(layer):
        layer.poly(((x - 52, base - 86), (x, base - 128), (x + 52, base - 86)), STONE[4])
        layer.poly(((x - 38, base - 90), (x, base - 118), (x + 38, base - 90)), STONE[2])
        layer.line(x - 52, base - 87, x, base - 128, STONE[6])
        layer.line(x - 51, base - 85, x, base - 126, STONE[5])
        layer.line(x, base - 128, x + 51, base - 87, STONE[5])
        block(layer, x - 54, base - 90, 108, 4, rng, top=3)
        layer.ellipse(x, base - 101, 6, 6, STONE[5])
        layer.ellipse(x, base - 101, 3.4, 3.4, VIOLET[2])
        layer.ellipse(x - 0.5, base - 101.5, 1.6, 1.6, VIOLET[4])
        block(layer, x - 3, base - 142, 6, 10, rng, top=2)
        block(layer, x - 8, base - 138, 16, 3, rng, top=2)

    kit.layered(img, DARK, roof)
    # Vão da porta, com o brilho subindo do fundo.
    img.ellipse(x, base - 56, 23, 22, STONE[5])
    img.poly(((x - 23, base - 56), (x + 23, base - 56), (x + 23, base - 12), (x - 23, base - 12)), STONE[5])
    img.ellipse(x, base - 55, 19, 18, DARK)
    img.poly(((x - 19, base - 55), (x + 19, base - 55), (x + 19, base - 12), (x - 19, base - 12)), DARK)
    for y in range(base - 46, base - 11):
        t = (y - (base - 46)) / 34
        for px in range(x - 18, x + 19):
            u = (px - x) / 19
            glow = t * t * 1.25 - u * u * 0.8 + (hash2(px // 2, y // 2, seed) - 0.5) * 0.28
            if glow > 0.7:
                img.set(px, y, VIOLET[3])
            elif glow > 0.42:
                img.set(px, y, VIOLET[2])
            elif glow > 0.2:
                img.set(px, y, VIOLET[1])
            elif glow > 0.04:
                img.set(px, y, VIOLET[0])
    img.line(x - 6, base - 70, x - 6, base - 24, VIOLET[0])
    img.line(x + 7, base - 70, x + 7, base - 24, VIOLET[0])
    for step, w in ((0, 27), (6, 33)):
        kit.layered(img, DARK, lambda l, step=step, w=w: block(l, x - w, base - 14 + step, w * 2, 3, rng, top=5))
    creeper(img, rng, x - 46, base - 118, 104, 5)
    creeper(img, rng, x + 36, base - 100, 66, 4)
    creeper(img, rng, x - 30, base - 110, 34, 7)
    kit.moss(img, rng, x - 30, base - 100, 24, 14, 40, GROVE)
    for dx, w in ((-70, 10), (70, 12), (60, 7)):
        kit.layered(img, DARK, lambda l, dx=dx, w=w: kit.rock_shape(l, x + dx, base - 2, w, w + 4, rng, STONE))
    return kit.framed(img, x, DARK)


def grave(seed, kind):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    tilt = rng.uniform(-3, 3)

    def stone_poly(layer, points, face):
        layer.poly([(px + 3, py - 1) for px, py in points], STONE[2])
        layer.poly(points, STONE[face])

    def draw(layer):
        if kind in ("round", "moss"):
            h, w = (30, 9) if kind == "round" else (25, 11)
            layer.ellipse(x + tilt + 3, base - h - 1, w, w * 0.85, STONE[2])
            stone_poly(layer, ((x - w, base), (x - w + tilt, base - h), (x + w + tilt, base - h), (x + w, base)), 4)
            layer.ellipse(x + tilt, base - h, w, w * 0.85, STONE[4])
            layer.line(x - w + 1, base - 2, x - w + 1 + tilt, base - h, STONE[5])
            layer.line(x - w + 2 + tilt, base - h - 5, x - 1 + tilt, base - h - w * 0.8, STONE[6])
            layer.line(x - 4 + tilt, base - h + 1, x + 4 + tilt, base - h + 1, STONE[1])
            layer.line(x + tilt, base - h - 3, x + tilt, base - h + 7, STONE[1])
            for k in (10, 14):
                layer.line(x - 5 + tilt / 2, base - h + k, x + 4 + tilt / 2, base - h + k, STONE[2])
        elif kind == "cross":
            stone_poly(layer, ((x - 3, base - 4), (x - 3 + tilt, base - 40), (x + 3 + tilt, base - 40), (x + 3, base - 4)), 4)
            stone_poly(layer, ((x - 11 + tilt, base - 32), (x + 11 + tilt, base - 32), (x + 11 + tilt, base - 26),
                               (x - 11 + tilt, base - 26)), 4)
            layer.line(x - 11 + tilt, base - 32, x + 10 + tilt, base - 32, STONE[6])
            layer.line(x - 3, base - 5, x - 3 + tilt, base - 40, STONE[5])
            stone_poly(layer, ((x - 9, base), (x - 6, base - 6), (x + 6, base - 6), (x + 9, base)), 3)
        elif kind == "wood":
            layer.poly(((x - 2, base), (x - 2 + tilt, base - 32), (x + 3 + tilt, base - 32), (x + 3, base)), WOOD[3])
            layer.poly(((x - 11 + tilt, base - 26), (x + 11 + tilt, base - 23), (x + 11 + tilt, base - 18),
                        (x - 11 + tilt, base - 21)), WOOD[4])
            layer.line(x - 11 + tilt, base - 26, x + 11 + tilt, base - 23, WOOD[5])
            layer.line(x - 2, base - 1, x - 2 + tilt, base - 31, WOOD[5])
            layer.line(x - 2 + tilt, base - 25, x + 3 + tilt, base - 19, PALE[0])
        elif kind == "ring":
            layer.ellipse(x + tilt + 2, base - 34, 12, 12, STONE[2])
            layer.ellipse(x + tilt, base - 33, 12, 12, STONE[4])
            layer.ellipse(x + tilt, base - 33, 7.6, 7.6, STONE[1])
            stone_poly(layer, ((x - 4, base - 2), (x - 3 + tilt, base - 48), (x + 4 + tilt, base - 48), (x + 5, base - 2)), 4)
            stone_poly(layer, ((x - 13 + tilt, base - 36), (x + 13 + tilt, base - 36), (x + 13 + tilt, base - 30),
                               (x - 13 + tilt, base - 30)), 4)
            layer.line(x - 4, base - 3, x - 3 + tilt, base - 47, STONE[6])
            layer.ellipse(x + tilt, base - 33, 2, 2, STONE[1])
            stone_poly(layer, ((x - 10, base), (x - 8, base - 6), (x + 8, base - 6), (x + 10, base)), 3)
        elif kind == "broken":
            stone_poly(layer, ((x - 11, base), (x - 11, base - 17), (x - 5, base - 23), (x - 1, base - 14), (x + 5, base - 19),
                               (x + 9, base - 10), (x + 10, base)), 4)
            layer.line(x - 10, base - 1, x - 10, base - 17, STONE[5])
            layer.line(x - 6, base - 8, x + 4, base - 8, STONE[2])
            kit.rock_shape(layer, x + 14, base, 9, 9, rng, STONE)
        elif kind == "obelisk":
            stone_poly(layer, ((x - 7, base - 8), (x - 5, base - 48), (x, base - 58), (x + 5, base - 48), (x + 7, base - 8)), 4)
            layer.poly(((x, base - 58), (x - 5, base - 48), (x - 1, base - 48)), STONE[6])
            layer.line(x - 6, base - 9, x - 4, base - 47, STONE[5])
            for k in (36, 30, 24, 18):
                layer.line(x - 2, base - k, x + 2, base - k + 1, STONE[1])
            block(layer, x - 11, base - 11, 22, 7, rng, top=4)

    kit.layered(img, DARK, draw)
    kit.moss(img, rng, x - 3, base - (8 if kind != "moss" else 22), 9, 8 if kind != "moss" else 14,
             8 if kind != "moss" else 22, GROVE)
    kit.blades(img, rng, x - 9, base, 9, 9, 8, GROVE[2:])
    kit.blades(img, rng, x + 10, base, 7, 7, 6, GROVE[2:])
    return kit.framed(img, x, DARK)


def tomb_slab(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    kit.layered(img, DARK, lambda l: block(l, x - 32, base - 16, 64, 8, rng, top=8))

    def lid(layer):
        layer.poly(((x - 29, base - 25), (x + 24, base - 27), (x + 28, base - 17), (x - 26, base - 14)), STONE[4])
        layer.line(x - 29, base - 25, x + 24, base - 27, STONE[6])
        layer.line(x - 26, base - 13, x + 28, base - 16, STONE[2])
        layer.line(x - 14, base - 20, x + 14, base - 21, STONE[1])
        layer.line(x - 7, base - 23, x - 6, base - 17, STONE[1])

    kit.layered(img, DARK, lid)
    kit.moss(img, rng, x - 18, base - 14, 14, 9, 22, GROVE)
    kit.moss(img, rng, x + 22, base - 6, 8, 5, 10, GROVE)
    return kit.framed(img, x, DARK)


def statue(seed):
    """Figura encapuzada de cabeça baixa sobre um plinto."""
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    kit.layered(img, DARK, lambda l: block(l, x - 17, base - 18, 34, 12, rng, top=6))

    def figure(layer):
        layer.poly(((x - 7, base - 50), (x + 6, base - 50), (x + 12, base - 16), (x - 12, base - 16)), STONE[4])
        layer.ellipse(x, base - 52, 7, 8, STONE[4])
        layer.ellipse(x - 1.5, base - 50, 3.4, 4.2, STONE[1])
        layer.line(x - 8, base - 48, x - 11, base - 18, STONE[6])
        layer.line(x - 6, base - 55, x - 2, base - 59, STONE[6])
        layer.poly(((x + 2, base - 46), (x + 6, base - 46), (x + 11, base - 18), (x + 6, base - 17)), STONE[2])
        for dx in (-5, -1, 3):
            layer.line(x + dx, base - 36, x + dx - 1, base - 19, STONE[2])
        layer.ellipse(x - 2, base - 38, 3, 2.4, STONE[5])

    kit.layered(img, DARK, figure)
    creeper(img, rng, x + 5, base - 48, 40, 3)
    kit.moss(img, rng, x - 8, base - 10, 10, 6, 14, GROVE)
    return kit.framed(img, x, DARK)


def lantern(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def draw(layer):
        layer.poly(((x - 2, base), (x - 2, base - 34), (x + 2, base - 34), (x + 2, base)), STONE[2])
        layer.line(x - 2, base - 33, x - 2, base - 1, STONE[4])
        block(layer, x - 7, base - 5, 14, 3, rng, top=3)
        layer.poly(((x - 8, base - 44), (x, base - 51), (x + 8, base - 44)), STONE[3])
        layer.poly(((x - 6, base - 44), (x + 6, base - 44), (x + 5, base - 33), (x - 5, base - 33)), VIOLET[1])
        layer.ellipse(x, base - 38, 3.4, 4.2, VIOLET[3])
        layer.ellipse(x - 0.5, base - 38, 1.6, 2.4, VIOLET[4])
        for dx in (-6, 5):
            layer.line(x + dx, base - 44, x + dx, base - 33, STONE[1])
        layer.line(x - 7, base - 33, x + 6, base - 33, STONE[3])

    kit.layered(img, DARK, draw)
    return kit.framed(img, x, DARK)


def iron_fence(seed, bent):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def draw(layer):
        for i, dx in enumerate(range(-36, 37, 9)):
            lean = rng.uniform(-1, 1) + (rng.uniform(-7, 7) if bent and i in (2, 3, 6) else 0)
            h = 24 + (6 if i % 4 == 0 else 0) - (9 if bent and i == 5 else 0)
            layer.line(x + dx, base, x + dx + lean, base - h, STONE[2])
            layer.line(x + dx + 1, base, x + dx + 1 + lean, base - h, STONE[1])
            layer.stamp((".a.", "aba", ".b."), int(x + dx + lean) - 1, base - h - 3, {"a": STONE[4], "b": STONE[2]})
        for y, tilt in ((base - 19, 2 if bent else 0), (base - 7, -1 if bent else 0)):
            layer.line(x - 37, y, x + 37, y + tilt, STONE[3])
            layer.line(x - 37, y + 1, x + 37, y + 1 + tilt, STONE[1])

    kit.layered(img, DARK, draw)
    kit.blades(img, rng, x - 22, base, 14, 10, 14, GROVE[2:])
    kit.blades(img, rng, x + 18, base, 16, 8, 12, GROVE[2:])
    return kit.framed(img, x, DARK)


def limb(img, x0, y0, x1, y1, w0, w1):
    length = math.hypot(x1 - x0, y1 - y0) or 1
    nx, ny = -(y1 - y0) / length, (x1 - x0) / length
    if nx > 0:
        nx, ny = -nx, -ny
    img.poly(((x0 + nx * w0 / 2, y0 + ny * w0 / 2), (x1 + nx * w1 / 2, y1 + ny * w1 / 2),
              (x1 - nx * w1 / 2, y1 - ny * w1 / 2), (x0 - nx * w0 / 2, y0 - ny * w0 / 2)), WOOD[2])
    img.line(x0, y0, x1, y1, WOOD[2])
    if w1 > 1.4:
        img.line(x0 + nx * w0 * 0.3, y0 + ny * w0 * 0.3, x1 + nx * w1 * 0.3, y1 + ny * w1 * 0.3, WOOD[4])
        img.line(x0 - nx * w0 * 0.32, y0 - ny * w0 * 0.32, x1 - nx * w1 * 0.3, y1 - ny * w1 * 0.3, WOOD[1])


def branch(img, rng, x, y, angle, length, width, depth):
    """Galho em cotovelos, com forquilhas que se abrem para cima e para os lados."""
    mx = x + math.cos(angle) * length * 0.55
    my = y + math.sin(angle) * length * 0.55
    bend = angle + rng.uniform(-0.55, 0.55)
    ex = mx + math.cos(bend) * length * 0.5
    ey = my + math.sin(bend) * length * 0.5
    limb(img, x, y, mx, my, width, width * 0.78)
    limb(img, mx, my, ex, ey, width * 0.78, width * 0.5)
    if depth <= 0:
        return
    for side in (-1, 1):
        turn = bend + side * rng.uniform(0.35, 1.0)
        turn = max(-math.pi - 0.15, min(0.15, turn))
        branch(img, rng, ex, ey, turn, length * rng.uniform(0.55, 0.75), width * 0.52, depth - 1)
    if rng.random() < 0.5:
        side = rng.choice((-1, 1))
        branch(img, rng, mx, my, angle + side * rng.uniform(0.8, 1.2), length * 0.4, width * 0.34, 0)


def dead_tree(seed, height, girth, lean, forks):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    top = base - height * 0.5
    for y in range(int(top), base + 1):
        t = (base - y) / (height * 0.5)
        center = x + lean * t + math.sin(t * 4.5 + seed) * 1.6
        half = girth / 2 * (1 - 0.3 * t) + math.exp(-t * 9) * girth * 0.3
        for px in range(int(center - half), int(center + half) + 1):
            u = (px + 0.5 - center) / half
            level = 4 if u < -0.55 else 3 if u < -0.1 else 2 if u < 0.45 else 1
            bark = value_noise(px / 1.7, y / 7.0, seed)
            level += -1 if bark > 0.66 else 1 if bark < 0.24 else 0
            img.set(px, y, pick(WOOD, level))
    for side in (-1, 1):
        limb(img, x + side * girth * 0.3, base - girth * 0.6, x + side * girth * 1.15, base - 1, girth * 0.34, 2)
    tx = x + lean
    for i, angle in enumerate(forks):
        branch(img, rng, tx + rng.uniform(-2, 2), top + (i % 2) * height * 0.12 + 2, angle,
               height * rng.uniform(0.24, 0.32), girth * (0.56 if i == 0 else 0.44), 2)
    img.ellipse(x + lean * 0.4 - 1, base - height * 0.24, girth * 0.18, girth * 0.32, WOOD[0])
    img.line(x + lean * 0.4 - girth * 0.3, base - height * 0.28, x + lean * 0.4 - girth * 0.22, base - height * 0.18, WOOD[5])
    kit.moss(img, rng, x - girth * 0.2, base - height * 0.1, girth * 0.6, height * 0.08, 9, GROVE)
    return kit.framed(img, x, DARK)


def leaves(img, rng, lobes, bias=0.0):
    props.canopy(img, lobes, GROVE, rng, bias=bias, sparkle=False)


def thicket(seed, half, height, bare):
    """Mata úmida e escura da borda, com galhos secos saindo por cima."""
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for dx in (-half * 0.5, half * 0.1, half * 0.58):
        limb(img, x + dx, base - 1, x + dx + rng.uniform(-5, 5), base - height * 0.55, 8, 6)
    for i in range(3 if bare else 2):
        px = x + rng.uniform(-half * 0.6, half * 0.6)
        branch(img, rng, px, base - height * 0.55, -math.pi / 2 + rng.uniform(-0.5, 0.5), height * 0.3, 7, 2)
    lobes = []
    count = 3 if bare else 5
    for i in range(count):
        px = x - half * 0.68 + i * half * 1.36 / (count - 1)
        lobes.append((px + rng.uniform(-7, 7), base - height * (0.45 if bare else 0.62) + rng.uniform(-7, 7),
                      half * 0.30, height * (0.20 if bare else 0.25)))
    for i in range(4):
        px = x - half * 0.56 + i * half * 0.37
        lobes.append((px + rng.uniform(-6, 6), base - height * 0.28 + rng.uniform(-4, 4), half * 0.29, height * 0.20))
    leaves(img, rng, lobes, bias=-0.45)
    leaves(img, rng, [(x - half * 0.6, base - 13, half * 0.24, 13), (x + half * 0.34, base - 12, half * 0.26, 12)], -0.9)
    return kit.framed(img, x, DARK)


def stump(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for side, reach in ((-1, 19), (1, 20), (-1, 10)):
        limb(img, x + side * 8, base - 8, x + side * reach, base - 1, 7, 2)
    for px in range(x - 11, x + 12):
        u = (px - x) / 11.5
        level = 4 if u < -0.6 else 3 if u < -0.15 else 2 if u < 0.45 else 1
        top = base - 22 - int(hash2(px // 3, 1, seed) * 12) if px % 7 else base - 18
        img.line(px, top, px, base - 2 + int(math.sqrt(max(0, 1 - u * u)) * 3), WOOD[level])
    img.ellipse(x, base - 20, 8, 4, WOOD[1])
    kit.moss(img, rng, x - 6, base - 10, 8, 8, 16, GROVE)
    return kit.framed(img, x, DARK)


def rocks(seed, pieces, amount):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for dx, lift, rx, height in pieces:
        kit.layered(img, DARK, lambda l: kit.rock_shape(l, x + dx, base - lift, rx, height, rng, STONE))
        kit.moss(img, rng, x + dx - rx * 0.25, base - lift - height * 0.76, rx * 0.8, height * 0.2,
                 int(amount * rx / 14), GROVE)
    for dx in (-22, -8, 16, 26):
        kit.blades(img, rng, x + dx, base, 9, 9, 7, GROVE[2:])
    return kit.framed(img, x, DARK)


def reeds(seed, colors, count, height, width, heads):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    kit.blades(img, rng, x, base, width, height, count, colors)
    for i in range(heads):
        px = x + rng.randrange(-width // 3, width // 3)
        top = base - int(height * rng.uniform(0.75, 1.15))
        img.line(px, base - 3, px, top, colors[3])
        img.stamp(("ab", "ab", "ab", "bb"), px, top - 3, {"a": WOOD[4], "b": WOOD[2]})
    return kit.framed(img, x, DARK)


def pale_flowers(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for dx in (-10, -3, 5, 11):
        kit.blades(img, rng, x + dx, base, 7, 8, 8, GROVE[2:])
    for dx, dy in sorted(((rng.randrange(-13, 14), rng.randrange(6, 15)) for _ in range(6)), key=lambda p: -p[1]):
        img.line(x + dx, base - dy, x + dx, base - 3, GROVE[4])
        img.stamp((".a.", "aba", ".c."), x + dx - 1, base - dy - 2, {"a": PALE[2], "b": VIOLET[3], "c": PALE[0]})
    return kit.framed(img, x, DARK)


def bones(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def draw(layer):
        for dx, dy, ex, ey in ((-13, -3, -2, -7), (2, -2, 14, -5), (-4, -1, 8, -10)):
            layer.line(x + dx, base + dy, x + ex, base + ey, PALE[1])
            layer.line(x + dx, base + dy + 1, x + ex, base + ey + 1, PALE[0])
            for px, py in ((x + dx, base + dy), (x + ex, base + ey)):
                layer.ellipse(px + 0.5, py + 0.5, 1.8, 1.6, PALE[1])
        layer.ellipse(x - 7, base - 11, 5.4, 4.6, PALE[1])
        layer.ellipse(x - 8, base - 12, 3.6, 2.8, PALE[2])
        layer.stamp(("a.a", "a.a"), x - 10, base - 11, {"a": DARK})
        layer.line(x - 9, base - 7, x - 6, base - 7, PALE[0])

    kit.layered(img, DARK, draw)
    kit.blades(img, rng, x + 12, base, 8, 8, 7, GROVE[2:])
    return kit.framed(img, x, DARK)


def build_props():
    north = -math.pi / 2
    return {
        "crypt": crypt(3),
        "arch": arch(5),
        "wall-long": wall(7, 46, (1.5, 5.5, 3, 3.6, 2, 4.4, 1)),
        "wall-low": wall(11, 32, (1, 2.8, 1.2, 2.4, 0.8)),
        "wall-corner": wall(13, 32, (6.4, 5, 2.2, 2.8, 1)),
        "column-tall": column(17, 74),
        "column-broken": column(19, 44),
        "statue": statue(23),
        "lantern": lantern(29),
        "grave-round": grave(31, "round"),
        "grave-moss": grave(37, "moss"),
        "grave-cross": grave(41, "cross"),
        "grave-wood": grave(43, "wood"),
        "grave-ring": grave(47, "ring"),
        "grave-broken": grave(53, "broken"),
        "grave-obelisk": grave(59, "obelisk"),
        "tomb-slab": tomb_slab(61),
        "fence-iron": iron_fence(67, False),
        "fence-bent": iron_fence(71, True),
        "stump": stump(73),
        "rock-a": rocks(79, ((-8, 5, 18, 28), (13, 1, 14, 19), (-2, 0, 9, 11)), 20),
        "rock-b": rocks(83, ((0, 3, 15, 34), (13, 0, 9, 12)), 16),
        "rock-c": rocks(89, ((-4, 1, 13, 17), (10, 0, 9, 11)), 14),
        "tree-a": dead_tree(97, 128, 16, -5, (north - 0.75, north + 0.55, north - 0.05)),
        "tree-b": dead_tree(101, 116, 19, 7, (north + 0.9, north - 0.5, north + 0.15)),
        "tree-c": dead_tree(103, 98, 12, -8, (north - 1.0, north + 0.35)),
        "tree-d": dead_tree(107, 140, 21, 4, (north - 0.95, north + 0.95, north - 0.25, north + 0.3)),
        "tree-e": dead_tree(109, 90, 11, 9, (north + 0.8, north - 0.4)),
        "thicket-wide": thicket(113, 76, 100, False),
        "thicket-small": thicket(127, 54, 82, False),
        "thicket-bare": thicket(131, 62, 96, True),
        "thicket-tall": thicket(157, 58, 112, False),
        "thicket-low": thicket(163, 70, 70, False),
        "tallgrass-reed": reeds(137, GROVE[3:], 34, 26, 26, 4),
        "tallgrass-grey": reeds(139, [GROVE[3], GROVE[4], GROVE[5], GROVE[6], GROVE[7], PALE[0]], 28, 17, 24, 0),
        "flowers-pale": pale_flowers(149),
        "tallgrass-bones": bones(151),
    }


# --- chão ----------------------------------------------------------------------


def pool_field(x, y):
    d = 1e9
    for cx, cy, rx, ry in POOLS:
        if abs(x - cx) < rx + 30 and abs(y - cy) < ry + 30:
            d = min(d, (math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * min(rx, ry))
    return d + (value_noise(x / 23, y / 17, SEED + 40) - 0.5) * 13


def pools(img, rng):
    field = {}
    for cx, cy, rx, ry in POOLS:
        for y in range(max(0, cy - ry - 18), min(HEIGHT, cy + ry + 18)):
            for x in range(max(0, cx - rx - 18), min(WIDTH, cx + rx + 18)):
                field[x, y] = pool_field(x, y)
    for (x, y), d in field.items():
        wave = value_noise(x / 30, y / 3.0, SEED + 41)
        if d < 0:
            depth = -d
            level = 4 if depth < 4 else 3 if depth < 10 else 2 if depth < 30 else 1
            if depth > 7 and wave > 0.70:
                level += 1
            if field.get((x, y - 8), 1.0) >= 0:
                level = 0 if field.get((x, y - 4), 1.0) >= 0 else 1
            elif field.get((x, y + 2), -1.0) >= 0:
                level = 5
            img.set(x, y, WATER[level])
        elif d < 10:
            grain = value_noise(x / 4, y / 3, SEED + 42)
            if d < 5 + grain * 5:
                img.set(x, y, MUD[1 if d < 3 else 2 if d < 7 else 3])
    shore = sorted(k for k, d in field.items() if 6 < d < 10)
    for x, y in rng.sample(shore, len(shore) // 28):
        kit.tuft(img, rng, x - 2, y - 3, TURF, 4, rng.choice((0, 1, 2, 4)))
    for x, y in rng.sample(shore, len(shore) // 90):
        kit.pebble(img, x - 2, y, rng.randrange(2), STONE[5], STONE[3], STONE[1])
    deep = sorted(k for k, d in field.items() if d < -12)
    for x, y in rng.sample(deep, len(deep) // 300):
        length = rng.randrange(4, 12)
        for i in range(length):
            if field.get((x + i, y), 1) < -5:
                img.set(x + i, y, WATER[5 if 1 < i < length - 2 else 4])
    for x, y, r in ((116, 932, 8), (134, 944, 6), (1110, 924, 7), (176, 908, 5), (1062, 940, 5)):
        img.ellipse(x + 1, y + 2, r, r * 0.5, WATER[0])
        img.ellipse(x, y, r, r * 0.5, GROVE[5])
        img.ellipse(x - 1, y - 1, r * 0.6, r * 0.3, GROVE[6])
        img.line(x, y, x + r, y - 2, WATER[2])


def twig(img, rng, x, y):
    a = rng.uniform(-0.6, 0.6)
    length = rng.randrange(8, 18)
    ex, ey = x + math.cos(a) * length, y + math.sin(a) * length * 0.6
    img.line(x, y + 1, ex, ey + 1, MUD[0])
    img.line(x, y, ex, ey, WOOD[4])
    mx, my = (x + ex) / 2, (y + ey) / 2
    img.line(mx, my, mx + rng.uniform(-3, 6), my - rng.uniform(3, 6), WOOD[3])


def clear_of_water(x, y):
    return pool_field(x, y) > 8


def build_ground():
    rng = random.Random(SEED)
    img, levels = kit.base_layer(WIDTH, HEIGHT, TURF, SEED, 3.6, edge_fall=2.6)
    mud = (MUD[1], MUD[2], MUD[3])
    soft = (TURF[2], MUD[2], MUD[3])
    # Solo exposto em manchas, mais fraco onde há luta.
    for cx, cy, rx, ry in ((214, 196, 58, 30), (560, 132, 48, 24), (1310, 190, 60, 34), (124, 560, 44, 52),
                           (768, 590, 118, 46), (1286, 722, 130, 66), (560, 900, 70, 34), (968, 920, 84, 36),
                           (240, 850, 60, 34), (1400, 760, 44, 56), (612, 470, 50, 28), (930, 440, 56, 28)):
        kit.patch(img, cx, cy, rx, ry, SEED + 50 + cx, mud)
    for cx, cy in ROUTE:
        for _ in range(3):
            kit.patch(img, cx + rng.randrange(-110, 110), cy + rng.randrange(-70, 70), rng.randrange(20, 44),
                      rng.randrange(10, 20), SEED + rng.randrange(900), soft, ragged=1.1)
    kit.turf(img, levels, TURF, rng, ROUTE, SEED, clumps=240)
    for x, y, rx, ry in GRAVE_MOUNDS:
        kit.patch(img, x, y, rx, ry, SEED + x, mud, ragged=0.4)
        for _ in range(3):
            kit.pebble(img, x + rng.randrange(-12, 10), y + rng.randrange(-5, 6), 2, STONE[5], STONE[3], STONE[1])
    edge = MUD[1]
    for i, points in enumerate(TRACKS):
        kit.trail(img, points, 14, SEED + 90 + i * 9, (MUD[1], MUD[2], MUD[3], MUD[4]), edge_tone=edge)
    for i, (points, half) in enumerate(ROADS):
        kit.trail(img, points, half, SEED + 60 + i * 9, (MUD[1], MUD[2], MUD[3], MUD[4]), edge_tone=edge)
    # Lajes quebradas da estrada velha.
    for points, half in ROADS:
        travelled = 0.0
        samples = kit.catmull(points)
        for (ax, ay), (bx, by) in zip(samples, samples[1:]):
            travelled -= math.hypot(bx - ax, by - ay)
            if travelled > 0:
                continue
            size = rng.choice((6, 8, 9, 11, 13))
            kit.flagstone(img, rng, bx + rng.uniform(-half * 0.6, half * 0.6), by + rng.uniform(-half * 0.4, half * 0.4),
                          size, size * rng.uniform(0.48, 0.62), STONE[1:6], MUD[0])
            travelled = size * 1.6 + rng.uniform(0, 34)
    # Piso da capela e calçada em frente à cripta.
    for row in range(5):
        for column in range(-6, 7):
            x = 770 + column * 25 + (row % 2) * 12 + rng.uniform(-3, 3)
            y = 556 + row * 14 + rng.uniform(-2, 2)
            if rng.random() < 0.92 - abs(column) * 0.11 - row * 0.1:
                kit.flagstone(img, rng, x, y, rng.uniform(9, 12), rng.uniform(5, 6.5), STONE[1:6], MUD[0])
    # Restos de calçada dentro das clareiras, gastos e esparsos.
    for cx, cy in ROUTE:
        for _ in range(2):
            x, y = cx + rng.randrange(-140, 140), cy + rng.randrange(-90, 90)
            for _ in range(rng.randrange(2, 5)):
                size = rng.choice((5, 7, 9))
                kit.flagstone(img, rng, x + rng.randrange(-22, 22), y + rng.randrange(-10, 10), size, size * 0.55,
                              (TURF[1], TURF[2], MUD[3], MUD[4], MUD[5]), TURF[1])
    pools(img, rng)
    # Galhos, pedrinhas e flores miúdas por todo o vale.
    placed = 0
    while placed < 130:
        x, y = rng.randrange(20, WIDTH - 30), rng.randrange(30, HEIGHT - 20)
        if clear_of_water(x, y):
            twig(img, rng, x, y)
            placed += 1
    for _ in range(430):
        x, y = rng.randrange(WIDTH - 6), rng.randrange(HEIGHT - 6)
        if clear_of_water(x, y):
            kit.pebble(img, x, y, rng.choice((0, 0, 2, 2, 1)), STONE[4], STONE[2], TURF[1])
    for _ in range(170):
        x, y = rng.randrange(10, WIDTH - 20), rng.randrange(10, HEIGHT - 20)
        if clear_of_water(x, y):
            for _ in range(rng.randrange(2, 6)):
                px, py = x + rng.randrange(-12, 13), y + rng.randrange(-6, 7)
                img.stamp((".a.", "aba", ".s."), px, py, {"a": PALE[1], "b": VIOLET[2], "s": TURF[2]})
    # Sombras.
    mask = set()
    for frame, x, y in PLACEMENTS:
        rx, ry = FOOTPRINTS[frame]
        if frame.startswith("thicket"):
            spread = {"thicket-wide": 80, "thicket-small": 58, "thicket-bare": 64, "thicket-tall": 62, "thicket-low": 72}[frame]
            kit.ragged_shadow(mask, WIDTH, HEIGHT, rng, x + spread * 0.3, y + 1, spread * 0.74, spread * 0.25, int(spread * 0.7))
        elif frame.startswith("tree"):
            kit.shadow_ellipse(mask, WIDTH, HEIGHT, x + 12, y, 26, 8, rim=0.2)
            for k in range(3):
                sx, sy = x + 24, y - 1
                ex, ey = sx + rng.randrange(16, 40), sy + rng.randrange(-8, 12)
                for t in range(20):
                    kit.shadow_ellipse(mask, WIDTH, HEIGHT, sx + (ex - sx) * t / 19, sy + (ey - sy) * t / 19, 2.4, 1.6)
        elif frame == "crypt":
            kit.shadow_ellipse(mask, WIDTH, HEIGHT, x + 30, y - 6, 80, 24, rim=0.14)
        else:
            kit.shadow_ellipse(mask, WIDTH, HEIGHT, x + rx * 0.35, y - ry * 0.2, rx * 1.1, ry * 0.72, rim=0.22)
    for frame, x, y in SOFT:
        kit.shadow_ellipse(mask, WIDTH, HEIGHT, x + 4, y - 1, 13, 4, rim=0.45)
    kit.remap(img, sorted(mask), lambda c: (c[0] * 0.66, c[1] * 0.72, c[2] * 0.82))
    glow(img)
    mist(img)
    return img


def glow(img):
    """Luz violeta derramada na frente da cripta e sob as lanternas."""
    rings = ([], [])
    for cx, cy, rx, ry in ((768, 560, 62, 30), (712, 570, 24, 12), (826, 570, 24, 12)):
        for y in range(int(cy - ry), int(cy + ry) + 1):
            for x in range(int(cx - rx), int(cx + rx) + 1):
                d = math.hypot((x - cx) / rx, (y - cy) / ry) + (value_noise(x / 6, y / 4, SEED + 70) - 0.5) * 0.3
                if d < 0.55:
                    rings[1].append(y * WIDTH + x)
                elif d < 1.0:
                    rings[0].append(y * WIDTH + x)
    violet = (128, 92, 190)
    kit.remap(img, rings[0], lambda c: kit.mix(c, violet, 0.14))
    kit.remap(img, rings[1], lambda c: kit.mix(c, violet, 0.28))


def mist(img):
    """Névoa baixa em faixas horizontais esgarçadas, mais densa nas poças e bordas, rala nas clareiras."""
    layers = ([], [], [])
    for y in range(HEIGHT):
        for x in range(WIDTH):
            warp = (value_noise(x / 120, y / 90, SEED + 81) - 0.5) * 46
            v = value_noise(x / 250, (y + warp) / 54, SEED + 82) * 0.66 + value_noise(x / 78, (y + warp) / 19, SEED + 83) * 0.34
            calm = kit.calm_distance(x, y, ROUTE)
            if calm < 190:
                v -= (1 - calm / 190) * 0.13
            v += (value_noise(x / 13, y / 3.6, SEED + 84) - 0.5) * 0.075
            if v > 0.76:
                layers[2].append(y * WIDTH + x)
            elif v > 0.69:
                layers[1].append(y * WIDTH + x)
            elif v > 0.62:
                layers[0].append(y * WIDTH + x)
    for keys, amount in zip(layers, (0.09, 0.18, 0.28)):
        kit.remap(img, keys, lambda c, amount=amount: kit.mix(c, MIST, amount))


def main():
    solid = [kit.obstacle_of(x, y, FOOTPRINTS[frame]) for frame, x, y in PLACEMENTS]
    solid += [(cx, cy, rx, ry) for cx, cy, rx, ry in POOLS]
    kit.check_layout(solid, ROUTE, SPAWNS, (WIDTH, HEIGHT), (170, 110))
    frames = build_props()
    ground = build_ground()
    aliases = {"oak-great": "thicket-wide", "oak-broad": "thicket-bare", "oak-light": "tree-a", "pine-tall": "tree-d"}
    kit.write_map("mist-hollow", "mistHollowMap",
                  "Vale das Brumas. `x` e `y` de cada objeto são o centro da base (origem 0,5 × 1), ordenado por `y`.",
                  "mist_hollow.py", ground, frames, aliases, PLACEMENTS + SOFT, solid, ROUTE, SPAWNS)


if __name__ == "__main__":
    main()
