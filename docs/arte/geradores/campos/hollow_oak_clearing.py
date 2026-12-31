#!/usr/bin/env python3
"""Gera o mapa da Clareira do Carvalho Oco: `ground.png`, `props.png` e `field/maps/hollow-oak-clearing.ts`.

Uma grande clareira de luta única contra o chefe, dominada pelo carvalho oco na borda norte: folhas âmbar,
raízes e um antigo círculo de pedras. Só a biblioteca padrão; a semente é fixa. Uso, a partir da raiz:

    python3 docs/arte/geradores/campos/hollow_oak_clearing.py
"""
import math
import random

import ruins_kit as kit  # primeiro: põe a pasta do gerador no caminho de importação
import props
from pixel import hash2, pick, ramp, value_noise

WIDTH, HEIGHT, SEED = 1536, 1024, 20270120

TURF = ramp("#1d1d12 #2b2b18 #3a381e #494524 #58522a #676031 #776f39 #8a8044")
EARTH = ramp("#261b14 #38281c #4b3624 #60462c #755836 #8a6c44")
AMBER = ramp("#1a0e09 #30170b #4e250d #733b0f #9a5713 #bf781b #dc9e2a #f2c752")
RUST = ramp("#1a0b09 #2f120f #4b1d12 #6d2c15 #924019 #b45b22 #d28332 #e8ac4c")
OLIVE = ramp("#0e150c #1b2811 #2b3e19 #40531f #596825 #767e2d #99943a #bcae4c")
STONE = ramp("#1d1a18 #322e29 #4a443b #655d50 #827a68 #a19a83 #c2bca0")
GLOW = ramp("#3a1808 #7c3a0c #c46c12 #f0a626 #ffe07a")
SAND = ramp("#85754a #968655 #a49461")
BARK = props.TRUNK
DARK = ramp("#140c09")[0]

# A luta é única: três âncoras próximas dentro da grande clareira.
ROUTE = ((652, 612), (884, 612), (768, 692))
CENTER = (768, 640)
RING = (540, 336)

# Meia largura e meia altura da base sólida de cada quadro.
FOOTPRINTS = {
    "hollow-oak": (122, 34),
    "stone-a": (17, 9), "stone-b": (19, 10), "stone-c": (15, 8), "stone-d": (21, 10), "stone-fallen": (34, 11),
    "stone-stub": (14, 8),
    "oak-amber": (24, 12), "oak-amber-b": (23, 11), "oak-rust": (22, 11), "oak-olive": (24, 12), "oak-young": (12, 8),
    "oak-olive-b": (21, 10), "oak-gnarled": (28, 13), "oak-slender": (16, 9),
    "thicket-wide": (70, 19), "thicket-small": (50, 16), "thicket-rust": (56, 17), "thicket-olive": (62, 18),
    "bush-amber": (22, 11), "bush-rust": (20, 10), "bush-olive": (24, 11),
    "rock-a": (27, 13), "rock-b": (19, 11), "log": (46, 13), "stump": (19, 10), "root-arch": (34, 10),
}

def on_ring(angle, rx, ry, center=CENTER):
    a = math.radians(angle)
    return round(center[0] + math.cos(a) * rx), round(center[1] + math.sin(a) * ry)


# Surgimentos: um anel junto das pedras, desviando do tronco ao norte.
SPAWNS = (
    (1204, 640), (1178, 734), (1112, 812), (1012, 884), (892, 916), (768, 930), (646, 918), (522, 886),
    (420, 820), (356, 736), (332, 640), (352, 532), (420, 452), (526, 412), (1012, 412), (1118, 456),
    (1186, 534),
)

# O antigo círculo: (quadro, ângulo em graus, folga radial). O norte fica aberto para o carvalho.
STONES = (
    ("stone-b", 0, 0), ("stone-a", 24, 4), ("stone-fallen", 47, 10), ("stone-d", 68, 0), ("stone-c", 90, 8),
    ("stone-a", 112, -2), ("stone-stub", 134, 6), ("stone-b", 157, 0), ("stone-d", 181, 4), ("stone-c", 205, 0),
    ("stone-a", 228, 6), ("stone-fallen", 312, 0), ("stone-d", 336, 2),
)


def stone_places():
    return tuple((frame, *on_ring(angle, RING[0] + slack, RING[1] + slack)) for frame, angle, slack in STONES)


PLACEMENTS = stone_places() + (
    ("hollow-oak", 768, 356),
    # Borda norte, aos lados do grande carvalho.
    ("thicket-wide", 74, 88), ("oak-amber", 186, 148), ("thicket-olive", 270, 70), ("oak-olive", 372, 154),
    ("thicket-rust", 446, 76), ("oak-gnarled", 520, 160), ("thicket-small", 556, 62), ("thicket-small", 982, 62),
    ("oak-amber-b", 1010, 170), ("thicket-olive", 1100, 72), ("oak-rust", 1180, 158), ("thicket-wide", 1270, 84),
    ("oak-slender", 1372, 152), ("thicket-rust", 1456, 90), ("oak-olive-b", 1508, 190),
    ("thicket-small", 130, 30), ("thicket-small", 350, 28), ("thicket-small", 1180, 28), ("thicket-small", 1370, 30),
    ("bush-amber", 296, 208), ("bush-rust", 1064, 218), ("rock-a", 454, 226), ("rock-b", 1120, 238),
    ("root-arch", 566, 318), ("root-arch", 972, 322),
    # Borda oeste.
    ("thicket-olive", 26, 206), ("oak-slender", 84, 300), ("thicket-small", 14, 368), ("oak-olive", 66, 452),
    ("thicket-rust", 20, 548), ("oak-amber", 92, 614), ("thicket-small", 12, 690), ("oak-gnarled", 70, 776),
    ("thicket-olive", 30, 876), ("oak-amber-b", 134, 918), ("oak-young", 176, 366), ("bush-amber", 160, 520),
    ("bush-olive", 172, 716), ("rock-a", 164, 812), ("stump", 190, 250),
    # Borda leste.
    ("thicket-wide", 1500, 278), ("oak-gnarled", 1446, 372), ("thicket-small", 1526, 460), ("oak-olive-b", 1462, 540),
    ("thicket-rust", 1520, 634), ("oak-slender", 1448, 718), ("thicket-small", 1524, 798), ("oak-rust", 1466, 884),
    ("oak-young", 1356, 330), ("bush-rust", 1378, 476), ("bush-amber", 1366, 626), ("log", 1344, 806),
    ("rock-b", 1388, 262),
    # Borda sul.
    ("thicket-wide", 74, 1022), ("oak-olive", 236, 1006), ("thicket-small", 330, 1024), ("oak-slender", 438, 1018),
    ("thicket-rust", 540, 1023), ("bush-olive", 636, 1008), ("thicket-olive", 728, 1023), ("oak-gnarled", 862, 1023),
    ("thicket-small", 946, 1024), ("oak-rust", 1062, 1010), ("thicket-wide", 1180, 1023), ("oak-olive-b", 1310, 1004),
    ("thicket-small", 1400, 1023), ("oak-gnarled", 1502, 1006),
    ("rock-a", 246, 902), ("stump", 1248, 926), ("bush-rust", 340, 952), ("bush-amber", 1148, 950),
)

# Samambaias, capins e cogumelos, sem colisão.
SOFT = (
    ("tallgrass-fern", 236, 224), ("tallgrass-gold", 408, 190), ("tallgrass-fern", 1122, 180),
    ("tallgrass-gold", 1318, 204), ("tallgrass-fern", 138, 398), ("tallgrass-gold", 146, 660),
    ("tallgrass-fern", 118, 848), ("tallgrass-gold", 302, 912), ("tallgrass-fern", 1416, 604),
    ("tallgrass-gold", 1394, 770), ("tallgrass-fern", 1300, 884), ("tallgrass-gold", 1402, 318),
    ("tallgrass-gold", 204, 570), ("tallgrass-fern", 210, 440), ("tallgrass-gold", 1330, 544),
    ("tallgrass-fern", 1290, 708), ("tallgrass-gold", 500, 976), ("tallgrass-fern", 800, 992),
    ("tallgrass-gold", 990, 966), ("tallgrass-fern", 524, 286), ("tallgrass-fern", 1024, 292),
    ("flowers-shroom", 604, 330), ("flowers-shroom", 930, 338), ("flowers-shroom", 196, 320),
    ("flowers-shroom", 1330, 420), ("flowers-shroom", 1296, 890), ("flowers-shroom", 258, 838),
    ("flowers-gold", 448, 270), ("flowers-gold", 1090, 280), ("flowers-gold", 246, 656),
    ("flowers-gold", 1310, 600), ("flowers-gold", 564, 954), ("flowers-gold", 1086, 900),
    ("tallgrass-stones", 1030, 954), ("tallgrass-stones", 374, 892), ("tallgrass-stones", 240, 480),
)

# Raízes que saem do carvalho e correm pelo chão: (pontos, grossura na origem). Ficam fora do centro da luta.
ROOTS = (
    (((720, 326), (668, 350), (630, 378), (560, 392), (470, 372), (380, 392), (300, 372), (236, 396)), 30),
    (((818, 326), (870, 350), (908, 382), (980, 394), (1070, 370), (1160, 398), (1250, 378), (1310, 410)), 30),
    (((736, 330), (712, 366), (696, 408), (640, 432), (598, 424)), 20),
    (((802, 330), (826, 366), (846, 410), (906, 430), (942, 420)), 20),
    (((664, 336), (590, 318), (540, 280), (470, 272)), 18),
    (((874, 338), (944, 314), (1000, 274), (1066, 268)), 18),
    (((768, 330), (766, 364), (778, 404), (760, 446), (772, 470)), 11),
)


# --- objetos -----------------------------------------------------------------


def limb(img, x0, y0, x1, y1, w0, w1):
    props.limb(img, x0, y0, x1, y1, w0, w1, BARK)


def bezier(p0, p1, p2, t):
    return tuple((1 - t) ** 2 * p0[a] + 2 * (1 - t) * t * p1[a] + t * t * p2[a] for a in (0, 1))


def root(img, p0, p1, p2, w0, w1, seed):
    """Raiz aérea curva e afilada: lombo claro em cima, barriga escura embaixo e sulcos ao longo do fio."""
    steps = int(math.dist(p0, p1) + math.dist(p1, p2))
    for i in range(steps + 1):
        t = i / steps
        cx, cy = bezier(p0, p1, p2, t)
        r = (w0 + (w1 - w0) * t ** 0.8) / 2
        for y in range(int(cy - r), int(cy + r) + 1):
            for x in range(int(cx - r), int(cx + r) + 1):
                if (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > r * r:
                    continue
                u = (y + 0.5 - cy) / r * 0.85 + (x + 0.5 - cx) / r * 0.3
                level = 4 if u < -0.5 else 3 if u < -0.05 else 2 if u < 0.5 else 1
                grain = value_noise(i / 16.0, (y - cy) / 2.6 + seed * 7, seed)
                level += -1 if grain > 0.62 else 1 if grain < 0.22 else 0
                img.set(x, y, pick(BARK, level))


def bark_column(img, cx, top, base, width_top, width_base, seed, lean=0.0):
    """Fuste com sulcos verticais, claro à esquerda e escuro à direita."""
    for y in range(int(top), int(base) + 1):
        t = (base - y) / max(1, base - top)
        center = cx + lean * t + math.sin(t * 5.0 + seed) * 2.4
        half = width_base / 2 + (width_top - width_base) / 2 * min(1, t * 1.8) + math.exp(-t * 8) * width_base * 0.2
        for px in range(int(center - half), int(center + half) + 1):
            u = (px + 0.5 - center) / half
            level = 4 if u < -0.62 else 3 if u < -0.18 else 2 if u < 0.42 else 1
            warp = math.sin(y / 21.0 + px / 33.0 + seed) * 2.6 + value_noise(px / 19, y / 30, seed) * 5
            ridge = value_noise((px + warp) / 3.4, y / 26.0, seed + 1)
            if ridge > 0.68:
                level -= 1
            elif ridge < 0.26:
                level += 1
            if value_noise(px / 2.2, y / 3.0, seed + 2) > 0.80:
                level -= 1
            img.set(px, y, pick(BARK, level))


def great_oak(seed):
    """O carvalho oco: fuste largo, raízes abertas, cavidade acesa e copa âmbar."""
    rng = random.Random(seed)
    img, x, base = kit.canvas(520, 420)

    # Copa do fundo, mais escura.
    def back(layer):
        lobes = [(x - 150, base - 232, 62, 44), (x - 70, base - 296, 76, 50), (x + 30, base - 318, 84, 52),
                 (x + 128, base - 276, 70, 46), (x + 176, base - 214, 52, 36), (x - 190, base - 186, 48, 32),
                 (x - 40, base - 230, 90, 56), (x + 74, base - 228, 84, 54)]
        props.canopy(layer, lobes, RUST, rng, bias=-0.5)

    kit.layered(img, DARK, back)

    def wood(layer):
        limb(layer, x - 30, base - 150, x - 150, base - 224, 44, 12)
        limb(layer, x + 30, base - 158, x + 148, base - 232, 46, 12)
        limb(layer, x - 8, base - 180, x - 56, base - 290, 40, 12)
        limb(layer, x + 14, base - 186, x + 68, base - 296, 34, 10)
        limb(layer, x - 96, base - 192, x - 176, base - 176, 18, 6)
        limb(layer, x + 92, base - 196, x + 178, base - 178, 18, 6)
        bark_column(layer, x, base - 196, base - 6, 118, 136, seed)
    kit.layered(img, DARK, wood)

    def foot(layer):
        for dx in range(-72, 73, 13):
            r = rng.uniform(9, 13)
            layer.ellipse(x + dx, base - 8 + rng.uniform(-3, 4), r, r * rng.uniform(0.7, 1.0), BARK[rng.choice((1, 2, 2))])
            layer.line(x + dx - r * 0.5, base - 12, x + dx - 1, base - 5, BARK[3])

    kit.layered(img, DARK, foot)

    # Sapopemas curvas que se abrem até o chão, de trás para a frente, cada uma com o próprio contorno.
    for k, (p0, p1, p2, w0, w1) in enumerate((
            ((-46, -104), (-66, -16), (-168, 0), 36, 3), ((46, -108), (68, -18), (170, -4), 38, 3),
            ((-46, -58), (-58, 0), (-122, 16), 30, 3), ((46, -62), (62, -2), (120, 14), 32, 3),
            ((-24, -46), (-24, 2), (-60, 18), 30, 3), ((26, -50), (30, 0), (64, 17), 30, 3))):
        kit.layered(img, DARK, lambda l: root(l, (x + p0[0], base + p0[1]), (x + p1[0], base + p1[1]),
                                              (x + p2[0], base + p2[1]), w0, w1, k + 3))

    # Cavidade: borda grossa de casca, interior escuro e brasa âmbar no fundo.
    cx, cy = x - 2, base - 74
    for rx, ry, tone_index in ((38, 56, 1), (34, 52, 4), (30, 48, 2)):
        img.ellipse(cx, cy, rx, ry, BARK[tone_index])
    img.ellipse(cx + 2, cy + 3, 27, 45, DARK)
    img.ellipse(cx - 2, cy - 1, 26, 43, DARK)
    for y in range(int(cy - 44), int(cy + 47)):
        for px in range(cx - 27, cx + 30):
            if img.get(px, y) != DARK:
                continue
            d = math.hypot((px - cx - 1) / 25.0, (y - cy - 18) / 34.0) + (hash2(px // 2, y // 2, seed) - 0.5) * 0.16
            if d < 0.20:
                img.set(px, y, GLOW[4])
            elif d < 0.40:
                img.set(px, y, GLOW[3])
            elif d < 0.62:
                img.set(px, y, GLOW[2])
            elif d < 0.84:
                img.set(px, y, GLOW[1])
            elif d < 1.02:
                img.set(px, y, GLOW[0])
    # Dentes de madeira partida no vão e raízes cruzando a soleira.
    for dx, h in ((-19, 17), (-9, 9), (13, 12), (21, 22)):
        img.poly(((cx + dx - 5, cy + 46), (cx + dx, cy + 46 - h), (cx + dx + 5, cy + 46)), BARK[1])
        img.line(cx + dx - 3, cy + 44, cx + dx, cy + 47 - h, BARK[3])
    for dx, h in ((-12, 18), (6, 25), (17, 12)):
        img.poly(((cx + dx - 4, cy - 42), (cx + dx + 1, cy - 42 + h), (cx + dx + 4, cy - 42)), BARK[2])
    # Soleira: duas raízes baixas, abaixo do vão.
    kit.layered(img, DARK, lambda l: root(l, (x - 34, base - 24), (x - 14, base - 16), (x + 18, base + 8), 15, 3, 21))
    kit.layered(img, DARK, lambda l: root(l, (x + 38, base - 22), (x + 22, base - 2), (x + 2, base + 12), 11, 3, 23))
    # Nós da casca.
    for dx, dy, r in ((-46, -124, 9), (42, -146, 7), (50, -62, 6)):
        img.ellipse(x + dx, base + dy, r, r * 1.3, BARK[1])
        img.ellipse(x + dx - 1, base + dy - 1, r * 0.66, r * 0.9, BARK[4])
        img.ellipse(x + dx, base + dy, r * 0.4, r * 0.6, BARK[0])
    kit.moss(img, rng, x - 46, base - 44, 22, 46, 70, OLIVE)
    kit.moss(img, rng, x - 100, base - 12, 34, 10, 34, OLIVE)
    kit.moss(img, rng, x + 100, base - 16, 30, 9, 20, OLIVE)
    for dx in (-150, -112, -74, -44, -8, 34, 70, 108, 152):
        kit.blades(img, rng, x + dx + rng.uniform(-6, 6), base + rng.uniform(4, 15), 20, 10, 16, TURF[2:])
    # Cogumelos nas raízes.
    for dx, dy in ((-92, -26), (-84, -31), (-100, -20), (84, -34), (93, -28)):
        img.stamp((".aaa.", "abbbc", "..d..", "..d.."), x + dx, base + dy,
                  {"a": GLOW[2], "b": GLOW[3], "c": GLOW[1], "d": STONE[5]})

    # Copa da frente, deixando o fuste e a cavidade à vista.
    def front(layer):
        lobes = [(x - 176, base - 212, 56, 40), (x - 112, base - 250, 66, 46), (x - 42, base - 270, 62, 42),
                 (x + 46, base - 274, 70, 44), (x + 118, base - 246, 68, 46), (x + 182, base - 200, 50, 36),
                 (x - 206, base - 170, 36, 26), (x - 132, base - 188, 46, 30), (x + 136, base - 186, 48, 31),
                 (x + 212, base - 164, 34, 24), (x, base - 214, 52, 30)]
        props.canopy(layer, lobes, AMBER, rng, bias=-0.15)
        props.canopy(layer, [(x - 70, base - 206, 40, 26), (x + 72, base - 208, 42, 26)], AMBER, rng, bias=-0.55,
                     sparkle=False)

    kit.layered(img, DARK, front)
    return kit.framed(img, x, DARK)


def oak(seed, colors, spread, height, trunk_width, lean):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    crown_y = base - height + spread * 0.62
    fork = base - height * 0.42
    props.trunk(img, x, base, height * 0.55, trunk_width, rng, lean=lean)
    limb(img, x + lean * 0.7, fork, x - spread * 0.55 + lean, crown_y + 6, trunk_width * 0.55, 3)
    limb(img, x + lean * 0.7, fork - 4, x + spread * 0.58 + lean, crown_y + 2, trunk_width * 0.5, 3)
    cx, s = x + lean, spread
    lobes = [(cx - s * 0.12, crown_y - s * 0.34, s * 0.50, s * 0.36), (cx + s * 0.40, crown_y - s * 0.18, s * 0.46, s * 0.34),
             (cx - s * 0.56, crown_y - s * 0.02, s * 0.46, s * 0.34), (cx + s * 0.62, crown_y + s * 0.20, s * 0.40, s * 0.28),
             (cx - s * 0.02, crown_y + s * 0.02, s * 0.52, s * 0.36), (cx - s * 0.52, crown_y + s * 0.30, s * 0.40, s * 0.27),
             (cx + s * 0.20, crown_y + s * 0.30, s * 0.42, s * 0.28)]
    lobes = [(a + rng.uniform(-6, 6), b + rng.uniform(-5, 5), c, d) for a, b, c, d in lobes]
    props.canopy(img, lobes, colors, rng)
    return kit.framed(img, x, DARK)


def thicket(seed, half, height, colors):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for dx, width in ((-half * 0.5, 9), (half * 0.12, 11), (half * 0.6, 7)):
        props.trunk(img, x + dx, base - 1, height * 0.45, width, rng, lean=rng.uniform(-4, 4), roots=False)
    lobes = []
    for i in range(5):
        px = x - half * 0.72 + i * half * 0.36
        lobes.append((px + rng.uniform(-9, 9), base - height * 0.66 + rng.uniform(-9, 9) + abs(i - 2) * rng.uniform(2, 9),
                      half * 0.30, height * 0.27))
    for i in range(4):
        px = x - half * 0.56 + i * half * 0.37
        lobes.append((px + rng.uniform(-6, 6), base - height * 0.37 + rng.uniform(-4, 4), half * 0.29, height * 0.22))
    props.canopy(img, lobes, colors, rng, bias=-0.45)
    props.canopy(img, [(x - half * 0.62, base - 14, half * 0.22, 13), (x + half * 0.36, base - 13, half * 0.24, 13)],
                 colors, rng, bias=-0.9, sparkle=False)
    return kit.framed(img, x, DARK)


def bush(seed, colors, rx, ry):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    cy = base - ry
    lobes = [(x, cy - ry * 0.28, rx * 0.58, ry * 0.70), (x - rx * 0.48, cy + ry * 0.16, rx * 0.52, ry * 0.62),
             (x + rx * 0.46, cy + ry * 0.10, rx * 0.54, ry * 0.66), (x + rx * 0.04, cy + ry * 0.34, rx * 0.56, ry * 0.60)]
    props.canopy(img, lobes, colors, rng, step=3, sparkle=False)
    return kit.framed(img, x, DARK)


def standing_stone(seed, height, half, lean, broken=False):
    """Menir talhado: face clara à esquerda, lateral na sombra, runa gasta e musgo."""
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def draw(layer):
        top = base - height
        if broken:
            points = [(x - half, base), (x - half + lean * 0.5, top + 10), (x - half * 0.4 + lean, top),
                      (x + lean, top + 9), (x + half * 0.5 + lean, top + 2), (x + half, base)]
        else:
            points = [(x - half, base), (x - half * 0.92 + lean, top + 11), (x - half * 0.45 + lean, top + 1),
                      (x + half * 0.25 + lean, top - 2), (x + half * 0.85 + lean, top + 8), (x + half, base)]
        layer.poly(points, STONE[3])
        layer.poly([(px + half * 0.55, py + 1) if px < x + lean * 0.5 else (px, py) for px, py in points], STONE[2])
        for (x0, y0), (x1, y1) in zip(points[:4], points[1:4]):
            layer.line(x0 + 1, y0, x1 + 1, y1 + 1, STONE[5])
        layer.line(x - half + 3, base - 4, x - half + 3 + lean, top + 13, STONE[4])
        layer.line(x - half + 5, base - 8, x - half + 5 + lean, top + 16, STONE[4])
        for _ in range(int(height * half / 20)):
            px, py = x + rng.uniform(-0.8, 0.8) * half + lean * 0.5, base - rng.uniform(4, height - 6)
            if layer.get(int(px), int(py)):
                shade = rng.choice((1, 1, 4))
                layer.set(int(px), int(py), STONE[shade])
                layer.set(int(px) + 1, int(py), STONE[shade])
        if height > 34:
            rx, ry = x + lean * 0.6 - 2, base - height * 0.56
            glyph = rng.choice((("..a..", ".a.a.", "a.a.a", "..a..", "..a.."), ("a...a", ".a.a.", "..a..", ".a.a.", "..a.."),
                                (".aaa.", "a...a", "a.a.a", "a...a", ".aaa.")))
            layer.stamp(glyph, int(rx) - 2, int(ry), {"a": STONE[1]})
            layer.stamp(glyph, int(rx) - 1, int(ry) + 1, {"a": GLOW[1]})

    kit.layered(img, DARK, draw)
    kit.moss(img, rng, x - half * 0.3 + lean, base - height + 8, half * 0.8, 7, 18, OLIVE)
    kit.moss(img, rng, x, base - 7, half, 7, 14, OLIVE)
    for dx in (-half - 3, half + 2):
        kit.blades(img, rng, x + dx, base + 1, 9, 10, 8, TURF[2:])
    return kit.framed(img, x, DARK)


def fallen_stone(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def draw(layer):
        layer.poly(((x - 36, base - 12), (x - 28, base - 24), (x + 30, base - 20), (x + 38, base - 8), (x + 32, base),
                    (x - 31, base - 2)), STONE[2])
        layer.poly(((x - 36, base - 13), (x - 28, base - 24), (x + 30, base - 20), (x + 36, base - 11),
                    (x - 30, base - 11)), STONE[4])
        layer.line(x - 28, base - 24, x + 30, base - 20, STONE[6])
        layer.line(x - 6, base - 23, x - 1, base - 3, DARK)
        layer.line(x - 5, base - 22, x, base - 3, STONE[4])
        layer.stamp(("a...a", ".a.a.", "..a..", ".a.a."), x + 10, base - 19, {"a": STONE[1]})

    kit.layered(img, DARK, draw)
    kit.moss(img, rng, x - 20, base - 16, 16, 7, 26, OLIVE)
    kit.moss(img, rng, x + 24, base - 7, 12, 6, 12, OLIVE)
    return kit.framed(img, x, DARK)


def rocks(seed, pieces):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for dx, lift, rx, height in pieces:
        kit.layered(img, DARK, lambda l: kit.rock_shape(l, x + dx, base - lift, rx, height, rng, STONE))
        kit.moss(img, rng, x + dx - rx * 0.25, base - lift - height * 0.76, rx * 0.8, height * 0.2, int(rx * 1.6), OLIVE)
    for dx in (-24, -6, 18):
        kit.blades(img, rng, x + dx, base, 9, 9, 7, TURF[2:])
    return kit.framed(img, x, DARK)


def root_arch(seed):
    """Raiz grossa que sai da terra em arco."""
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    kit.layered(img, DARK, lambda l: root(l, (x - 40, base - 2), (x - 6, base - 62), (x + 40, base - 3), 15, 8, seed))
    kit.layered(img, DARK, lambda l: root(l, (x - 4, base - 30), (x - 10, base - 40), (x - 16, base - 44), 7, 2, seed + 1))
    kit.moss(img, rng, x - 12, base - 30, 18, 6, 26, OLIVE)
    for dx in (-38, 38):
        kit.blades(img, rng, x + dx, base + 1, 16, 10, 14, TURF[2:])
    return kit.framed(img, x, DARK)


def fern(seed, colors, width, height, fronds):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for i in range(fronds):
        t = i / (fronds - 1) * 2 - 1
        reach = t * width / 2 + rng.uniform(-3, 3)
        lift = height * (1 - abs(t) * 0.45) * rng.uniform(0.8, 1.1)
        for k in range(18):
            s = k / 17
            px = x + reach * s
            py = base - lift * math.sin(s * math.pi * 0.72) / 0.9
            level = 3 + int(s * 3) + (1 if t < 0 else 0)
            img.set(int(px), int(py), pick(colors, level))
            if k % 2 == 0 and s < 0.9:
                size = max(1, int((1 - s) * 5))
                img.line(px, py, px - size, py + size * 0.7, pick(colors, level - 1))
                img.line(px, py, px + size, py + size * 0.7, pick(colors, level - 2))
    return kit.framed(img, x, DARK)


def mushrooms(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for dx, size in ((-9, 4), (2, 6), (11, 3), (-2, 3)):
        h = size + rng.randrange(2, 5)
        img.poly(((x + dx - 1, base), (x + dx - 1, base - h), (x + dx + 2, base - h), (x + dx + 2, base)), STONE[5])
        img.ellipse(x + dx + 0.5, base - h, size, size * 0.6, RUST[5])
        img.ellipse(x + dx, base - h - 1, size * 0.6, size * 0.3, RUST[6])
        img.set(x + dx - size // 2, base - h - 1, STONE[6])
    kit.blades(img, rng, x, base, 24, 6, 14, TURF[2:])
    return kit.framed(img, x, DARK)


def gold_flowers(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for dx in (-10, -3, 5, 11):
        kit.blades(img, rng, x + dx, base, 8, 9, 9, TURF[2:])
    for dx, dy in sorted(((rng.randrange(-13, 14), rng.randrange(6, 14)) for _ in range(7)), key=lambda p: -p[1]):
        img.line(x + dx, base - dy, x + dx, base - 3, TURF[5])
        img.stamp((".a.", "aba", ".a."), x + dx - 1, base - dy - 2, {"a": AMBER[7], "b": RUST[4]})
    return kit.framed(img, x, DARK)


def small_stones(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for dx, w, h in ((-9, 8, 9), (5, 11, 12), (16, 5, 6)):
        kit.layered(img, DARK, lambda l, dx=dx, w=w, h=h: kit.rock_shape(l, x + dx, base, w, h, rng, STONE))
    kit.blades(img, rng, x - 2, base, 28, 8, 16, TURF[2:])
    return kit.framed(img, x, DARK)


def build_props():
    return {
        "hollow-oak": great_oak(7),
        "stone-a": standing_stone(11, 58, 15, 1),
        "stone-b": standing_stone(13, 72, 17, -3),
        "stone-c": standing_stone(17, 46, 13, 4),
        "stone-d": standing_stone(19, 64, 19, 0),
        "stone-stub": standing_stone(23, 28, 12, 2, broken=True),
        "stone-fallen": fallen_stone(29),
        "oak-amber": oak(31, AMBER, 52, 114, 17, 4),
        "oak-amber-b": oak(37, AMBER, 47, 104, 15, -6),
        "oak-rust": oak(41, RUST, 45, 108, 14, -4),
        "oak-olive": oak(43, OLIVE, 54, 118, 18, 5),
        "oak-olive-b": oak(47, OLIVE, 44, 96, 13, -7),
        "oak-young": oak(53, AMBER, 27, 72, 8, 3),
        "oak-gnarled": oak(149, RUST, 56, 100, 22, -9),
        "oak-slender": oak(151, AMBER, 36, 112, 10, 8),
        "thicket-wide": thicket(59, 76, 102, OLIVE),
        "thicket-small": thicket(61, 56, 86, OLIVE),
        "thicket-rust": thicket(67, 64, 94, RUST),
        "thicket-olive": thicket(71, 70, 78, AMBER),
        "bush-amber": bush(73, AMBER, 23, 16),
        "bush-rust": bush(79, RUST, 21, 15),
        "bush-olive": bush(83, OLIVE, 26, 18),
        "rock-a": rocks(89, ((-9, 5, 18, 27), (13, 1, 14, 19), (-1, 0, 9, 11))),
        "rock-b": rocks(97, ((0, 2, 15, 30), (12, 0, 9, 11))),
        "log": props.log(101),
        "stump": props.stump(103),
        "root-arch": root_arch(107),
        "tallgrass-fern": fern(109, [OLIVE[1], OLIVE[2], AMBER[2], AMBER[3], AMBER[4], AMBER[5], AMBER[6]], 40, 24, 9),
        "tallgrass-gold": fern(113, TURF[1:], 30, 22, 8),
        "tallgrass-stones": small_stones(127),
        "flowers-shroom": mushrooms(131),
        "flowers-gold": gold_flowers(137),
    }


# --- chão ----------------------------------------------------------------------


def leaf(img, rng, x, y, colors):
    level = rng.choice((3, 4, 4, 5, 5, 6))
    rows = rng.choice((("aa.", ".ab"), (".a", "ab"), ("aab",), (".ab.", "aaab", ".b.."), ("a.", "ab")))
    img.stamp(rows, int(x), int(y), {"a": colors[level], "b": colors[level - 2]})


def ground_root(img, rng, points, width):
    samples = kit.catmull(points, step=2.0)
    total = len(samples)
    for layer, (grow, tone_index, dx, dy) in enumerate(((1.5, 0, 1, 3), (0.0, 2, 0, 0), (-0.55, 3, -1, -1.5),
                                                        (-0.85, 4, -2, -2.5))):
        for i, (x, y) in enumerate(samples):
            half = width / 2 * (1 - 0.82 * i / total) + 0.6
            r = half + grow if grow > 0 else half * (1 + grow)
            if r >= 0.7:
                color_index = DARK if layer == 0 else BARK[tone_index]
                img.ellipse(x + dx, y + dy, r, r * 0.72, color_index)
    for i, (x, y) in enumerate(samples):
        half = width / 2 * (1 - 0.82 * i / total)
        if i % 9 == 0 and half > 3:
            img.line(x - half * 0.4, y - 1, x + half * 0.3, y + 1, BARK[1])
        if i % 14 == 0 and rng.random() < 0.6 and half > 2:
            kit.tuft(img, rng, x - 3, y + half * 0.4, TURF, 4, rng.choice((2, 3, 5, 6)))


def build_ground():
    rng = random.Random(SEED)
    img, levels = kit.base_layer(WIDTH, HEIGHT, TURF, SEED, 4.1, edge_fall=3.0, edge_reach=230)
    cx, cy = CENTER
    for px, py, rx, ry in ((190, 200, 70, 34), (1330, 230, 76, 36), (170, 770, 66, 44), (1360, 690, 58, 46),
                           (520, 950, 80, 34), (1060, 950, 84, 36)):
        kit.patch(img, px, py, rx * 0.8, ry * 0.8, SEED + px, (TURF[1], EARTH[1], EARTH[2]), ragged=1.2)
    kit.turf(img, levels, TURF, rng, ROUTE, SEED, clumps=250)
    # Onde se luta, capim seco e terra clara: os atores escuros (couro, casca e verde) se destacam.
    worn = (TURF[6], TURF[6], TURF[7])
    bare = (SAND[1], SAND[1], SAND[2])
    kit.patch(img, cx, cy + 8, 390, 222, SEED + 50, worn, ragged=0.5)
    kit.patch(img, cx - 6, cy + 6, 288, 158, SEED + 53, (TURF[7], SAND[0], SAND[1]), ragged=0.55)
    for px, py, rx, ry in ((cx - 90, cy - 16, 92, 44), (cx + 108, cy + 40, 104, 46), (cx + 20, cy + 84, 70, 30),
                           (cx + 60, cy - 70, 76, 34)):
        kit.patch(img, px, py, rx, ry, SEED + px, bare, ragged=0.9)
    # Poucos capins claros, para o centro não ficar liso nem salpicado.
    for _ in range(150):
        x, y = cx + rng.gauss(0, 150), cy + rng.gauss(0, 82)
        kit.tuft(img, rng, x, y, TURF, 6, rng.choice((2, 3, 5, 6)))
    # Trilha de chegada pelo sul e uma que se perde a leste.
    for i, (points, half) in enumerate((
            (((700, 1060), (716, 968), (762, 912), (742, 846), (768, 790)), 20),
            (((1570, 500), (1436, 470), (1330, 438), (1230, 470), (1150, 540)), 15))):
        kit.trail(img, points, half, SEED + 60 + i * 9, (EARTH[1], EARTH[2], EARTH[3], EARTH[4]), edge_tone=EARTH[1])
    # O sulco do antigo círculo: lajes gastas, com falhas.
    for step in range(150):
        angle = step * 360 / 150
        if 244 < angle < 298 or hash2(step // 4, 3, SEED) < 0.22:
            continue
        x, y = on_ring(angle, RING[0] - 26 + rng.uniform(-5, 5), RING[1] - 22 + rng.uniform(-4, 4))
        size = rng.choice((6, 7, 9, 10))
        kit.flagstone(img, rng, x, y, size, size * 0.55, (EARTH[1], STONE[2], STONE[3], STONE[4], STONE[5]), EARTH[0])
    # Anel interno quase apagado, em pedrinhas.
    for step in range(96):
        if hash2(step // 3, 7, SEED) < 0.4:
            continue
        x, y = on_ring(step * 360 / 96, 318 + rng.uniform(-4, 4), 186 + rng.uniform(-3, 3))
        kit.pebble(img, x, y, rng.choice((0, 2, 2)), STONE[4], STONE[2], EARTH[1])
    for points, width in ROOTS:
        ground_root(img, rng, points, width)
    # Folhas caídas: densas sob as copas, espalhadas pelas bordas e raras no meio da luta.
    for frame, x, y in PLACEMENTS:
        if not frame.startswith(("oak", "thicket", "bush")):
            continue
        colors = RUST if "rust" in frame else AMBER
        count = 70 if frame.startswith("oak") else 46
        for _ in range(count):
            leaf(img, rng, x + 14 + rng.gauss(0, 34), y + 8 + rng.gauss(0, 15), colors)
    for _ in range(520):
        leaf(img, rng, 768 + rng.gauss(0, 190), 392 + rng.gauss(0, 30), AMBER if rng.random() < 0.7 else RUST)
    placed = 0
    while placed < 900:
        x, y = rng.randrange(8, WIDTH - 10), rng.randrange(8, HEIGHT - 10)
        ring = math.hypot((x - cx) / RING[0], (y - cy) / RING[1])
        if ring < 0.72 and rng.random() < 0.82:
            continue
        for _ in range(rng.randrange(1, 4)):
            leaf(img, rng, x + rng.randrange(-9, 10), y + rng.randrange(-5, 6), AMBER if rng.random() < 0.65 else RUST)
        placed += 1
    for k in range(46):
        x, y = on_ring(k * 360 / 46 + rng.uniform(-4, 4), rng.uniform(372, 480), rng.uniform(232, 296))
        for _ in range(rng.randrange(3, 9)):
            leaf(img, rng, x + rng.gauss(0, 13), y + rng.gauss(0, 7), AMBER if rng.random() < 0.6 else RUST)
        for _ in range(rng.randrange(1, 4)):
            kit.tuft(img, rng, x + rng.randrange(-16, 17), y + rng.randrange(-8, 9), TURF, 4, rng.choice((0, 1, 2, 4)))
    for _ in range(300):
        x, y = rng.randrange(WIDTH - 6), rng.randrange(HEIGHT - 6)
        kit.pebble(img, x, y, rng.choice((0, 0, 2, 2, 1)), STONE[4], STONE[2], TURF[1])
    # Sombras.
    mask = set()
    for frame, x, y in PLACEMENTS:
        rx, ry = FOOTPRINTS[frame]
        if frame == "hollow-oak":
            kit.ragged_shadow(mask, WIDTH, HEIGHT, rng, x + 58, y + 4, 208, 46, 190)
        elif frame.startswith(("oak", "thicket")):
            spread = {"thicket-wide": 84, "thicket-small": 62, "thicket-rust": 70, "thicket-olive": 76, "oak-young": 30}
            spread = spread.get(frame, 52)
            kit.ragged_shadow(mask, WIDTH, HEIGHT, rng, x + spread * 0.34, y + 1, spread * 0.74, spread * 0.27,
                              int(spread * 0.8))
        elif frame.startswith("stone") and frame != "stone-fallen":
            for step in range(20):
                t = step / 19
                kit.shadow_ellipse(mask, WIDTH, HEIGHT, x + 6 + t * 34, y - 4 + t * 10, rx * (1 - t * 0.35), ry * 0.7)
        else:
            kit.shadow_ellipse(mask, WIDTH, HEIGHT, x + rx * 0.3, y - ry * 0.2, rx * 1.12, ry * 0.72, rim=0.22)
    for frame, x, y in SOFT:
        kit.shadow_ellipse(mask, WIDTH, HEIGHT, x + 4, y - 1, 14, 4, rim=0.45)
    kit.remap(img, sorted(mask), lambda c: (c[0] * 0.66, c[1] * 0.66, c[2] * 0.82))
    light(img)
    return img


def light(img):
    """Luz dourada: brasa do oco derramada ao pé do tronco e um clarão suave no meio da clareira."""
    for cx, cy, rx, ry, strength, steps in ((766, 392, 176, 76, 0.24, 6), (740, 622, 350, 196, 0.085, 4)):
        rings = [[] for _ in range(steps)]
        for y in range(max(0, int(cy - ry * 1.2)), min(HEIGHT, int(cy + ry * 1.2) + 1)):
            for x in range(int(cx - rx * 1.2), int(cx + rx * 1.2) + 1):
                d = math.hypot((x - cx) / rx, (y - cy) / ry) + (value_noise(x / 21, y / 11, SEED + 90) - 0.5) * 0.36 \
                    + (value_noise(x / 6, y / 3.5, SEED + 91) - 0.5) * 0.16
                if d < 1.0:
                    rings[min(steps - 1, int((1 - d) * steps))].append(y * WIDTH + x)
        for index, keys in enumerate(rings):
            amount = strength * (index + 1) / steps
            kit.remap(img, keys, lambda c, amount=amount: kit.mix(c, (255, 190, 80), amount))


def main():
    solid = [kit.obstacle_of(x, y, FOOTPRINTS[frame]) for frame, x, y in PLACEMENTS]
    kit.check_layout(solid, ROUTE, SPAWNS, (WIDTH, HEIGHT), (240, 170))
    frames = build_props()
    ground = build_ground()
    aliases = {"oak-great": "oak-gnarled", "oak-broad": "oak-amber", "oak-light": "oak-rust", "pine-tall": "oak-slender"}
    kit.write_map("hollow-oak-clearing", "hollowOakClearingMap",
                  "Clareira do Carvalho Oco. `x` e `y` de cada objeto são o centro da base (origem 0,5 × 1).",
                  "hollow_oak_clearing.py", ground, frames, aliases, PLACEMENTS + SOFT, solid, ROUTE, SPAWNS,
                  atlas_width=900)


if __name__ == "__main__":
    main()
