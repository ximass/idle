"""Objetos de Campos Verdes: árvores, moitas, pedras, tronco, toco, cerca, placa e ruína.

Cada construtor devolve o quadro já recortado. O centro da base no chão é o meio da borda inferior do quadro.
"""
import math
import random

from pixel import Image, hash2, pick, ramp, value_noise

LEAF = ramp("#08171a #0e2d2b #184238 #25593a #366d39 #508334 #74972e #9aad31 #c0bf46")
LEAF_WARM = ramp("#111f18 #1c3a24 #2e552a #47702a #65872a #879d2b #a9b236 #c6c448 #ded866")
PINE = ramp("#07151a #0d2a2c #15403a #1f5642 #2f6c47 #48834b #6c9a50")
TRUNK = ramp("#1d1210 #35241b #503722 #6e4f2e #8f6b3a #b08d52 #cdaf72")
STONE = ramp("#262524 #45423a #66614f #878066 #a69d7f #c4bb9a #dfd8b8")
TEAL = ramp("#0f3330 #1b5a50 #2c8270 #49a78c #7fc9a8")
BERRY = ramp("#5a1620 #a32a2c #dd5a3c")
BLOOM = ramp("#8e8a78 #d9d3b4 #f6f0d2 #e0a632 #5c7fc4 #94b4e6")
BARE = ramp("#1f1917 #3a302a #574a3d #766553 #968470 #b6a58c")
OUTLINE_LEAF = ramp("#061114")[0]
OUTLINE_WOOD = ramp("#190f0e")[0]

_FOLIAGE = set(LEAF) | set(LEAF_WARM) | set(PINE) | set(BERRY) | set(BLOOM) | set(TEAL)
_LIGHT = (-0.50, -0.68, 0.54)

LEAF_STAMPS = (
    (".cc..", "caaa.", ".aaab", "..bb."),
    ("..cc.", ".aaac", "baaa.", ".bb.."),
    (".ca.", "caab", ".ab."),
    ("..c..", ".caa.", "baaab", ".b.b."),
    (".c.c.", "caaaa", ".baa.", "..b.."),
)


def _leaf(img, rng, x, y, colors, level):
    tones = {"a": pick(colors, level), "b": pick(colors, level - 1), "c": pick(colors, level + 1)}
    rows = LEAF_STAMPS[rng.randrange(len(LEAF_STAMPS))]
    img.stamp(rows, int(x) - 2, int(y) - 2, tones)


def canopy(img, lobes, colors, rng, bias=0.0, step=4, sparkle=True):
    """Copa em volumes (`lobes`: cx, cy, rx, ry), cada um coberto por folhas com a luz no alto à esquerda."""
    top = len(colors) - 2
    for cx, cy, rx, ry in lobes:
        img.ellipse(cx, cy, rx * 0.84, ry * 0.80, colors[2])
    for cx, cy, rx, ry in sorted(lobes, key=lambda lobe: lobe[1] + lobe[3] * 0.4):
        # Sombra projetada do volume sobre o que está atrás dele.
        img.ellipse(cx + 2, cy + 4, rx * 0.92, ry * 0.86, colors[1])
        points = []
        y = cy - ry
        row = 0
        while y <= cy + ry:
            x = cx - rx + (step / 2 if row % 2 else 0)
            while x <= cx + rx:
                points.append((x + rng.uniform(-1.3, 1.3), y + rng.uniform(-1.3, 1.3)))
                x += step
            y += step - 1
            row += 1
        for px, py in sorted(points, key=lambda p: p[1]):
            dx, dy = (px - cx) / rx, (py - cy) / ry
            d2 = dx * dx + dy * dy
            if d2 > 1.04:
                continue
            nz = math.sqrt(max(0.0, 1 - d2))
            light = dx * _LIGHT[0] + dy * _LIGHT[1] + nz * _LIGHT[2]
            level = int(math.floor(1.9 + max(-0.35, light) * 4.7 + bias + rng.uniform(-0.45, 0.45)))
            _leaf(img, rng, px, py, colors, max(1, min(top, level)))
        if sparkle:
            for _ in range(int(rx * ry / 70)):
                a, r = rng.uniform(math.pi * 0.95, math.pi * 1.65), rng.uniform(0.35, 0.85)
                x, y = int(cx + math.cos(a) * rx * r), int(cy + math.sin(a) * ry * r)
                img.set(x, y, colors[-1])
                img.set(x + 1, y, colors[-2])
                img.set(x, y + 1, colors[-2])


def outline(img):
    """Contorno escuro de 1 px em volta de tudo que é opaco."""
    marks = []
    for y in range(img.h):
        for x in range(img.w):
            if img.get(x, y):
                continue
            for dx, dy in ((0, -1), (-1, 0), (1, 0), (0, 1)):
                near = img.get(x + dx, y + dy)
                if near:
                    marks.append((x, y, OUTLINE_LEAF if near in _FOLIAGE else OUTLINE_WOOD))
                    break
    for x, y, index in marks:
        img.set(x, y, index)


def trunk(img, x, base, height, width, rng, lean=0.0, colors=TRUNK, roots=True):
    """Tronco afinando para cima, com casca vertical e raízes abertas na base."""
    seed = rng.randrange(1 << 16)
    for y in range(int(base - height), int(base) + 1):
        t = (base - y) / height
        center = x + lean * t + math.sin(t * 4.2 + seed % 7) * 1.4
        half = width / 2 * (1 - 0.38 * t) + (math.exp(-t * 12) * width * 0.22 if roots else 0)
        for px in range(int(center - half), int(center + half) + 1):
            u = (px + 0.5 - center) / half
            level = 4 if u < -0.55 else 3 if u < -0.1 else 2 if u < 0.45 else 1
            bark = value_noise(px / 1.7, y / 7.0, seed)
            level += -1 if bark > 0.66 else 1 if bark < 0.24 else 0
            img.set(px, y, pick(colors, level))
    if roots:
        for side, reach, rise in ((-1, 1.0, 0.7), (1, 1.05, 0.62), (-1, 0.45, 0.4), (1, 0.4, 0.35)):
            limb(img, x + side * width * 0.3, base - width * rise, x + side * width * (0.5 + reach * 0.55),
                 base - (0 if reach > 0.9 else -2), width * 0.3, 2, colors)


def limb(img, x0, y0, x1, y1, w0, w1, colors=TRUNK):
    length = math.hypot(x1 - x0, y1 - y0) or 1
    nx, ny = -(y1 - y0) / length, (x1 - x0) / length
    if nx > 0:
        nx, ny = -nx, -ny
    img.poly(((x0 + nx * w0 / 2, y0 + ny * w0 / 2), (x1 + nx * w1 / 2, y1 + ny * w1 / 2),
              (x1 - nx * w1 / 2, y1 - ny * w1 / 2), (x0 - nx * w0 / 2, y0 - ny * w0 / 2)), colors[2])
    img.line(x0 + nx * w0 * 0.34, y0 + ny * w0 * 0.34, x1 + nx * w1 * 0.3, y1 + ny * w1 * 0.3, colors[4])
    img.line(x0 - nx * w0 * 0.34, y0 - ny * w0 * 0.34, x1 - nx * w1 * 0.3, y1 - ny * w1 * 0.3, colors[1])


def _frame(img, anchor_x):
    """Recorta mantendo o centro da base no meio da borda inferior."""
    outline(img)
    left, top, right, bottom = img.bbox()
    half = max(anchor_x - left, right - anchor_x)
    out = Image(half * 2, bottom - top)
    out.paste(img, half - anchor_x, -top)
    return out


def _canvas():
    return Image(240, 200), 120, 184


def oak(seed, colors, spread, height, trunk_width, lean=0.0):
    rng = random.Random(seed)
    img, x, base = _canvas()
    crown_y = base - height + spread * 0.62
    fork = base - height * 0.42
    trunk(img, x, base, height * 0.55, trunk_width, rng, lean=lean)
    limb(img, x + lean * 0.7, fork, x - spread * 0.55 + lean, crown_y + 6, trunk_width * 0.55, 3)
    limb(img, x + lean * 0.7, fork - 4, x + spread * 0.58 + lean, crown_y + 2, trunk_width * 0.5, 3)
    cx = x + lean
    s = spread
    lobes = [
        (cx - s * 0.12, crown_y - s * 0.34, s * 0.50, s * 0.36),
        (cx + s * 0.40, crown_y - s * 0.18, s * 0.46, s * 0.34),
        (cx - s * 0.56, crown_y - s * 0.02, s * 0.46, s * 0.34),
        (cx + s * 0.62, crown_y + s * 0.20, s * 0.40, s * 0.28),
        (cx - s * 0.02, crown_y + s * 0.02, s * 0.52, s * 0.36),
        (cx - s * 0.52, crown_y + s * 0.30, s * 0.40, s * 0.27),
        (cx + s * 0.20, crown_y + s * 0.30, s * 0.42, s * 0.28),
    ]
    lobes = [(a + rng.uniform(-3, 3), b + rng.uniform(-2, 2), c, d) for a, b, c, d in lobes]
    canopy(img, lobes, colors, rng)
    return _frame(img, x)


def young_tree(seed):
    rng = random.Random(seed)
    img, x, base = _canvas()
    trunk(img, x, base, 56, 8, rng, lean=3)
    limb(img, x + 2, base - 30, x - 14, base - 54, 4, 2)
    canopy(img, [(x + 3, base - 76, 21, 18), (x - 12, base - 60, 19, 15), (x + 18, base - 56, 17, 14),
                 (x + 1, base - 49, 18, 13)], LEAF_WARM, rng)
    return _frame(img, x)


def pine(seed, height, half_width):
    rng = random.Random(seed)
    img, x, base = _canvas()
    trunk(img, x, base, height * 0.3, 10, rng)
    tiers = 6
    for tier in range(tiers):
        t = tier / tiers
        bottom = base - height * 0.16 - t * height * 0.70
        half = half_width * (1 - t * 0.72)
        rise = height * 0.27 * (1 - t * 0.25)
        teeth = max(3, int(half / 6))
        points = [(x, bottom - rise)]
        for i in range(teeth * 2 + 1):
            px = x + half - i * half / teeth
            droop = (5 if i % 2 == 0 else -2) + rng.uniform(-1.5, 1.5)
            curve = abs(px - x) / half
            points.append((px, bottom + droop - (1 - curve) * 3 + curve * 2))
        img.poly(points, PINE[1])
        # Ramos em traços curvos descendo do eixo, claros do lado da luz.
        for _ in range(int(half * rise / 11)):
            v = rng.random() ** 0.8
            u = rng.uniform(-1, 1) * (0.15 + 0.85 * v)
            px, py = x + u * half * 0.92, bottom - rise * (1 - v) * 0.92
            level = 4 if u < -0.45 else 3 if u < 0.15 else 2
            level += 1 if v > 0.72 and u < 0.3 else 0
            side = -1 if u < 0 else 1
            for k in range(rng.randrange(3, 6)):
                qx = int(px + side * k)
                qy = int(py + k * 0.55)
                if img.get(qx, qy):
                    img.set(qx, qy, PINE[max(1, level - (1 if k > 3 else 0))])
                    img.set(qx, qy + 1, PINE[max(1, level - 2)])
            if img.get(int(px), int(py) - 1):
                img.set(int(px), int(py) - 1, PINE[min(6, level + 1)])
    return _frame(img, x)


def dead_tree(seed):
    rng = random.Random(seed)
    img, x, base = _canvas()
    trunk(img, x, base, 66, 14, rng, lean=-4, colors=BARE)
    limb(img, x - 4, base - 62, x - 9, base - 100, 8, 2, BARE)
    limb(img, x - 3, base - 46, x + 24, base - 74, 7, 3, BARE)
    limb(img, x + 14, base - 64, x + 34, base - 66, 3, 1, BARE)
    limb(img, x + 20, base - 71, x + 22, base - 90, 3, 1, BARE)
    limb(img, x - 6, base - 58, x - 30, base - 74, 6, 2, BARE)
    limb(img, x - 20, base - 68, x - 25, base - 88, 3, 1, BARE)
    limb(img, x - 8, base - 84, x + 7, base - 96, 3, 1, BARE)
    img.ellipse(x - 2, base - 30, 3.2, 5, BARE[0])
    img.line(x - 5, base - 35, x - 4, base - 25, BARE[4])
    return _frame(img, x)


def bush(seed, colors, rx, ry, dots=None, count=0):
    rng = random.Random(seed)
    img, x, base = _canvas()
    cy = base - ry
    lobes = [(x, cy - ry * 0.28, rx * 0.58, ry * 0.70), (x - rx * 0.48, cy + ry * 0.16, rx * 0.52, ry * 0.62),
             (x + rx * 0.46, cy + ry * 0.10, rx * 0.54, ry * 0.66), (x + rx * 0.04, cy + ry * 0.34, rx * 0.56, ry * 0.60)]
    canopy(img, lobes, colors, rng, step=3, sparkle=False)
    placed = 0
    while placed < count:
        px = int(x + rng.uniform(-0.8, 0.8) * rx)
        py = int(cy + rng.uniform(-0.6, 0.6) * ry)
        if img.get(px, py) and img.get(px, py - 2):
            for dx, dy, tone in dots:
                img.set(px + dx, py + dy, tone)
            placed += 1
    return _frame(img, x)


def thicket(seed, half, height, colors):
    """Massa de mata fechada para a borda do mapa, com troncos à vista na base."""
    rng = random.Random(seed)
    img, x, base = _canvas()
    for dx, width in ((-half * 0.5, 9), (half * 0.12, 11), (half * 0.6, 7)):
        trunk(img, x + dx, base - 1, height * 0.45, width, rng, lean=rng.uniform(-4, 4), roots=False)
    lobes = []
    for i in range(5):
        px = x - half * 0.72 + i * half * 0.36
        lobes.append((px + rng.uniform(-6, 6), base - height * 0.66 + rng.uniform(-6, 6) + abs(i - 2) * 6,
                      half * 0.30, height * 0.27))
    for i in range(4):
        px = x - half * 0.56 + i * half * 0.37
        lobes.append((px + rng.uniform(-6, 6), base - height * 0.37 + rng.uniform(-4, 4),
                      half * 0.29, height * 0.22))
    canopy(img, lobes, colors, rng, bias=-0.3)
    canopy(img, [(x - half * 0.62, base - 14, half * 0.22, 13), (x + half * 0.36, base - 13, half * 0.24, 13)],
           colors, rng, bias=-0.8, sparkle=False)
    return _frame(img, x)


def _rock_shape(img, cx, base, rx, height, rng):
    """Pedra facetada: um topo claro e faces laterais sombreadas conforme a orientação."""
    angles = (180, 214, 252, 292, 328, 0, 34, 82, 128)
    points = []
    cy = base - height * 0.45
    for angle in angles:
        a = math.radians(angle + rng.uniform(-9, 9))
        r = rng.uniform(0.86, 1.08)
        points.append((cx + math.cos(a) * rx * r, min(base, cy + math.sin(a) * height * 0.56 * r)))
    peak = (cx - rx * rng.uniform(0.05, 0.3), cy - height * rng.uniform(0.02, 0.14))
    for i, a in enumerate(points):
        b = points[(i + 1) % len(points)]
        mx, my = (a[0] + b[0]) / 2 - peak[0], (a[1] + b[1]) / 2 - peak[1]
        length = math.hypot(mx / rx, my / height) or 1
        light = (-0.55 * mx / rx - 0.83 * my / height) / length
        level = max(1, min(5, int(math.floor(3.1 + light * 2.1))))
        img.poly((peak, a, b), STONE[level])
        if light > 0.45:
            img.line(a[0], a[1] + 1, b[0], b[1] + 1, STONE[min(6, level + 1)])
    for i in (0, 2, 4):
        img.line(peak[0], peak[1], (points[i][0] + peak[0]) / 2, (points[i][1] + peak[1]) / 2, STONE[4])
    for _ in range(3):
        x, y = cx + rng.uniform(-0.5, 0.6) * rx, cy + rng.uniform(-0.15, 0.3) * height
        for _ in range(int(rng.uniform(4, 9))):
            if img.get(int(x), int(y)):
                img.set(int(x), int(y), STONE[1])
                img.set(int(x) + 1, int(y), STONE[4])
            x += rng.choice((0, 1, 1))
            y += rng.choice((0, 1))
    for _ in range(int(rx * height / 26)):
        x, y = int(cx + rng.uniform(-1, 1) * rx), int(base - rng.random() * height)
        near = img.get(x, y)
        if near in STONE[2:6]:
            img.set(x, y, STONE[STONE.index(near) + rng.choice((-1, 1))])


def _moss(img, rng, cx, cy, rx, ry, amount):
    for _ in range(amount):
        x = int(cx + rng.gauss(0, rx * 0.45))
        y = int(cy + rng.gauss(0, ry * 0.45))
        if img.get(x, y) and img.get(x, y - 1) and img.get(x, y + 2):
            tone = rng.choice((4, 5, 5, 6))
            img.stamp((".a.", "aab", ".b."), x - 1, y - 1, {"a": LEAF_WARM[tone], "b": LEAF_WARM[tone - 2]})


def rocks(seed, pieces, moss):
    """`pieces`: (dx, subida, meia largura, altura), do fundo para a frente."""
    rng = random.Random(seed)
    img, x, base = _canvas()
    for dx, lift, rx, height in pieces:
        layer = Image(img.w, img.h)
        _rock_shape(layer, x + dx, base - lift, rx, height, rng)
        outline(layer)
        img.paste(layer, 0, 0)
        _moss(img, rng, x + dx - rx * 0.25, base - lift - height * 0.78, rx * 0.8, height * 0.2, int(moss * rx / 14))
    for dx in range(-36, 38, 5):
        if img.get(x + dx, base - 2) and rng.random() < 0.8:
            for k in range(rng.randrange(3, 8)):
                img.set(x + dx + k // 4, base - k, LEAF_WARM[3 + k // 2 if k < 6 else 6])
                img.set(x + dx - 2 - k // 5, base - k // 2 - 1, LEAF_WARM[3])
    return _frame(img, x)


def log(seed):
    rng = random.Random(seed)
    img, x, base = _canvas()
    left, right, top = x - 42, x + 34, base - 27
    for px in range(left, right + 1):
        sag = math.sin((px - left) / 17) * 1.5
        for py in range(int(top + sag), int(base - 3 + sag) + 1):
            v = (py - top - sag) / 24
            level = 4 if v < 0.16 else 5 if v < 0.3 else 3 if v < 0.6 else 2 if v < 0.82 else 1
            bark = value_noise(px / 8.0, py / 1.6, seed)
            level += -1 if bark > 0.66 else 1 if bark < 0.22 else 0
            img.set(px, py, pick(TRUNK, level))
    for px, py in ((left, base - 22), (left + 1, base - 13), (left - 1, base - 7)):
        img.poly(((px - 7, py - 1), (px + 3, py - 4), (px + 3, py + 4)), TRUNK[3])
    cut = right + 1
    img.ellipse(cut, base - 15, 8, 12.5, TRUNK[2])
    img.ellipse(cut, base - 15, 6.4, 10.6, TRUNK[5])
    img.ellipse(cut + 0.5, base - 14.5, 4.4, 7.6, TRUNK[4])
    img.ellipse(cut + 0.5, base - 14.5, 3.0, 5.4, TRUNK[5])
    img.ellipse(cut + 1, base - 14, 1.4, 2.4, TRUNK[3])
    img.line(cut - 3, base - 23, cut, base - 15, TRUNK[2])
    limb(img, x - 6, top + 4, x - 14, top - 12, 8, 6)
    img.ellipse(x - 14.5, top - 12, 3.4, 2.4, TRUNK[5])
    _moss(img, rng, x - 22, top + 4, 26, 5, 46)
    _moss(img, rng, x + 14, top + 3, 16, 4, 20)
    return _frame(img, x)


def stump(seed):
    rng = random.Random(seed)
    img, x, base = _canvas()
    for side, reach in ((-1, 21), (1, 22), (-1, 11)):
        limb(img, x + side * 9, base - 9, x + side * reach, base - 1 + (reach < 15) * 3, 8, 2)
    for px in range(x - 13, x + 14):
        u = (px - x) / 13.5
        level = 4 if u < -0.6 else 3 if u < -0.15 else 2 if u < 0.45 else 1
        foot = base - 3 + int(math.sqrt(max(0, 1 - u * u)) * 4)
        for py in range(base - 20, foot):
            bark = value_noise(px / 1.7, py / 6.0, seed)
            img.set(px, py, pick(TRUNK, level + (-1 if bark > 0.66 else 1 if bark < 0.24 else 0)))
    img.ellipse(x, base - 21, 13.5, 7.5, TRUNK[2])
    img.ellipse(x, base - 21.5, 12, 6.2, TRUNK[5])
    img.ellipse(x + 1, base - 21, 8.5, 4.2, TRUNK[4])
    img.ellipse(x + 1, base - 21, 6, 2.8, TRUNK[6])
    img.ellipse(x + 2, base - 21, 2.6, 1.2, TRUNK[3])
    img.line(x + 2, base - 21, x + 10, base - 18, TRUNK[2])
    img.poly(((x - 12, base - 23), (x - 9, base - 34), (x - 6, base - 25)), TRUNK[4])
    _moss(img, rng, x - 9, base - 12, 7, 8, 16)
    return _frame(img, x)


def _plank(img, points, level, rng):
    img.poly(points, TRUNK[level])
    (x0, y0), (x1, y1) = points[0], points[1]
    img.line(x0, y0, x1, y1, TRUNK[level + 2])
    (x2, y2), (x3, y3) = points[-2], points[-1]
    img.line(x2, y2 - 1, x3, y3 - 1, TRUNK[level - 1])
    for _ in range(5):
        t = rng.random()
        x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + rng.uniform(2, 4)
        img.line(x, y, x + rng.uniform(2, 6), y, TRUNK[level - 1])


def _post(img, x, base, height, width, lean=0):
    top = base - height
    half = width / 2
    img.poly(((x - half + lean, top + 2), (x + half + lean, top + 2), (x + half, base), (x - half, base)), TRUNK[2])
    img.line(x - half + lean, top + 2, x - half, base - 1, TRUNK[4])
    img.line(x - half + 1 + lean, top + 2, x - half + 1, base - 1, TRUNK[3])
    img.line(x + half - 1 + lean, top + 2, x + half - 1, base - 1, TRUNK[1])
    img.poly(((x - half + lean, top + 3), (x + lean - 1, top - 1), (x + half + lean, top + 3),
              (x + lean, top + 5)), TRUNK[5])


def fence(seed):
    rng = random.Random(seed)
    img, x, base = _canvas()
    _plank(img, ((x - 46, base - 30), (x - 12, base - 28), (x - 12, base - 23), (x - 46, base - 25)), 3, rng)
    _plank(img, ((x - 46, base - 17), (x - 12, base - 16), (x - 12, base - 11), (x - 46, base - 12)), 3, rng)
    _plank(img, ((x - 14, base - 29), (x + 17, base - 27), (x + 16, base - 22), (x - 14, base - 24)), 3, rng)
    _plank(img, ((x - 14, base - 15), (x + 8, base - 7), (x + 6, base - 2), (x - 15, base - 10)), 2, rng)
    _plank(img, ((x + 26, base - 9), (x + 49, base - 5), (x + 48, base - 1), (x + 25, base - 4)), 2, rng)
    _post(img, x - 44, base, 39, 7)
    _post(img, x - 13, base - 1, 40, 7, lean=1)
    _post(img, x + 18, base, 33, 7, lean=6)
    return _frame(img, x)


def signpost(seed):
    rng = random.Random(seed)
    img, x, base = _canvas()
    _post(img, x, base, 54, 7)
    _plank(img, ((x - 19, base - 49), (x + 12, base - 50), (x + 12, base - 40), (x - 19, base - 39),
                 (x - 25, base - 44)), 4, rng)
    _plank(img, ((x - 11, base - 35), (x + 19, base - 33), (x + 25, base - 28), (x + 18, base - 24),
                 (x - 11, base - 26)), 3, rng)
    for px, py in ((x, base - 45), (x, base - 30)):
        img.set(px, py, STONE[5])
        img.set(px + 1, py + 1, STONE[1])
    for dx, width, height, lift in ((-8, 9, 8, 0), (7, 7, 6, -1)):
        _rock_shape(img, x + dx, base + lift, width, height, rng)
    return _frame(img, x)


def block(img, x, y, width, height, rng, top=5):
    """Bloco de pedra talhada: face de cima, face frontal e lateral direita na sombra."""
    img.poly(((x, y), (x + width, y), (x + width, y + top), (x, y + top)), STONE[5])
    img.poly(((x, y + top), (x + width, y + top), (x + width, y + top + height), (x, y + top + height)), STONE[3])
    img.line(x, y, x + width - 1, y, STONE[6])
    img.line(x, y + top, x + width - 1, y + top, STONE[4])
    img.line(x, y + top, x, y + top + height - 1, STONE[4])
    img.poly(((x + width - 3, y + 1), (x + width, y + 1), (x + width, y + top + height),
              (x + width - 3, y + top + height)), STONE[2])
    img.line(x, y + top + height - 1, x + width - 1, y + top + height - 1, STONE[1])
    for _ in range(int(width * height / 22)):
        px, py = x + rng.randrange(2, max(3, width - 3)), y + top + rng.randrange(2, max(3, height - 2))
        img.set(px, py, STONE[2])
        img.set(px + 1, py, STONE[2 + 2 * (rng.random() < 0.5)])


def ivy(img, rng, x, y, length, spread):
    for i in range(length):
        px = x + math.sin(i / 4.0) * spread + rng.uniform(-2, 2)
        py = y + i
        if not img.get(int(px), int(py)):
            continue
        _leaf(img, rng, px, py, LEAF_WARM, rng.choice((2, 3, 4, 5)) if i % 3 else 6)


def _with_outline(img, draw):
    layer = Image(img.w, img.h)
    draw(layer)
    outline(layer)
    img.paste(layer, 0, 0)


def shrine(seed):
    """Oratório quebrado com nicho, degrau e hera."""
    rng = random.Random(seed)
    img, x, base = _canvas()

    def wall(layer):
        for column, (left, rows) in enumerate(((-38, 6), (-22, 7), (-6, 7), (10, 6), (26, 3))):
            for row in range(rows):
                top = base - 20 - row * 11
                shift = 0 if row % 2 == 0 or column in (0, 4) else 3
                block(layer, x + left + shift, top, 16 - (shift if column == 3 else 0), 8, rng, top=3)
        for px, py, w in ((-38, -80, 16),):
            block(layer, x + px, base + py, w, 5, rng, top=4)

    _with_outline(img, wall)
    # Nicho em arco com a estatueta.
    img.ellipse(x - 6, base - 55, 14.5, 15, STONE[1])
    img.poly(((x - 20, base - 55), (x + 9, base - 55), (x + 9, base - 20), (x - 20, base - 20)), STONE[1])
    img.ellipse(x - 6, base - 54, 11, 12, STONE[0])
    img.poly(((x - 17, base - 54), (x + 5, base - 54), (x + 5, base - 20), (x - 17, base - 20)), STONE[0])
    # Estatueta encapuzada, de mãos postas.
    img.poly(((x - 9, base - 43), (x - 3, base - 43), (x, base - 34), (x, base - 22), (x - 12, base - 22),
              (x - 12, base - 34)), STONE[4])
    img.ellipse(x - 6, base - 47, 4.6, 5.0, STONE[4])
    img.ellipse(x - 6.5, base - 46, 2.6, 3.0, STONE[2])
    img.ellipse(x - 7, base - 46.5, 1.8, 2.2, STONE[5])
    img.line(x - 10, base - 42, x - 12, base - 24, STONE[6])
    img.line(x - 9, base - 50, x - 6, base - 52, STONE[6])
    img.ellipse(x - 6, base - 36, 2.4, 2.2, STONE[6])
    img.line(x - 10, base - 40, x - 7, base - 36, STONE[2])
    img.line(x - 2, base - 40, x - 5, base - 36, STONE[2])
    for fold in (-9, -6, -3):
        img.line(x + fold, base - 31, x + fold - (1 if fold < -6 else -1 if fold > -6 else 0), base - 23, STONE[2])

    def pediment(layer):
        layer.poly(((x - 27, base - 80), (x - 6, base - 101), (x + 15, base - 80)), STONE[4])
        layer.poly(((x - 20, base - 82), (x - 6, base - 95), (x + 8, base - 82)), STONE[2])
        layer.line(x - 27, base - 81, x - 6, base - 101, STONE[6])
        layer.line(x - 6, base - 101, x + 14, base - 81, STONE[5])
        layer.ellipse(x - 6, base - 86, 3.4, 3.4, STONE[5])
        layer.ellipse(x - 6, base - 86, 1.4, 1.4, STONE[1])
        block(layer, x - 29, base - 82, 46, 3, rng, top=3)

    _with_outline(img, pediment)
    ivy(img, rng, x - 22, base - 96, 20, 3)
    for dx, dy in ((-18, -20), (-2, -20)):
        _with_outline(img, lambda layer, dx=dx, dy=dy: block(layer, x + dx - 4, base + dy, 20, 5, rng, top=5))
    _with_outline(img, lambda layer: block(layer, x - 24, base - 10, 38, 5, rng, top=5))
    _with_outline(img, lambda layer: block(layer, x + 24, base - 14, 17, 8, rng, top=5))
    _with_outline(img, lambda layer: block(layer, x - 46, base - 11, 14, 6, rng, top=4))
    ivy(img, rng, x - 34, base - 82, 58, 4)
    ivy(img, rng, x - 27, base - 84, 24, 6)
    ivy(img, rng, x + 12, base - 72, 34, 5)
    canopy(img, [(x - 36, base - 7, 11, 8), (x + 42, base - 8, 9, 8)], LEAF, rng, step=3, sparkle=False)
    for px, py in ((-41, -11), (-33, -8), (-37, -4), (41, -11), (46, -6)):
        img.stamp((".a.", "aoa", ".a."), x + px, base + py, {"a": BLOOM[2], "o": BLOOM[3]})
    return _frame(img, x)


def pillar(seed):
    rng = random.Random(seed)
    img, x, base = _canvas()
    _with_outline(img, lambda layer: block(layer, x - 14, base - 12, 28, 6, rng, top=6))

    def shaft(layer):
        for px in range(x - 9, x + 9):
            u = (px - x + 0.5) / 9
            level = 5 if u < -0.55 else 4 if u < -0.1 else 3 if u < 0.45 else 2
            jag = 4 if px < x - 4 else 0 if px < x + 2 else 7
            layer.line(px, base - 49 + jag + int(hash2(px, 3, seed) * 3), px, base - 8, STONE[level])
        for px in (x - 5, x, x + 4):
            layer.line(px, base - 38, px, base - 10, STONE[2])
        layer.line(x - 9, base - 28, x + 8, base - 27, STONE[1])
        layer.line(x - 9, base - 27, x + 8, base - 26, STONE[5])

    _with_outline(img, shaft)
    ivy(img, rng, x - 4, base - 36, 30, 6)
    _moss(img, rng, x + 6, base - 10, 8, 4, 10)
    return _frame(img, x)


def banner(seed):
    rng = random.Random(seed)
    img, x, base = _canvas()
    _post(img, x, base, 72, 5)
    _plank(img, ((x - 4, base - 66), (x + 27, base - 66), (x + 27, base - 62), (x - 4, base - 62)), 3, rng)
    for px in range(x + 4, x + 25):
        u = px - x - 4
        wave = math.sin(u / 3.2)
        level = 3 if wave > 0.45 else 2 if wave > -0.4 else 1
        tail = 36 + int(wave * 2) - (9 if 8 <= u <= 12 else 0) - int(hash2(px, 1, seed) * 3)
        img.line(px, base - 62, px, base - 62 + tail, TEAL[level])
        img.set(px, base - 62, TEAL[4])
        img.set(px, base - 61 + tail - 6, TEAL[4] if level == 3 else TEAL[2])
    img.stamp(("..a..", ".aaa.", "aabaa", ".aaa.", "..a.."), x + 12, base - 52, {"a": BLOOM[3], "b": BLOOM[2]})
    for dx, width, height in ((-5, 8, 8), (6, 6, 6)):
        _rock_shape(img, x + dx, base, width, height, rng)
    return _frame(img, x)


def tall_grass(seed, width, height, blades):
    rng = random.Random(seed)
    img, x, base = _canvas()
    order = sorted((rng.uniform(-width / 2, width / 2), rng.uniform(-4, 0)) for _ in range(blades))
    order.sort(key=lambda p: p[1])
    for dx, dy in order:
        length = height * rng.uniform(0.5, 1.0) * (1 - abs(dx) / width * 0.7)
        bend = dx / width * 1.4 + rng.uniform(-0.25, 0.25)
        level = rng.choice((3, 4, 4, 5))
        for k in range(int(length)):
            t = k / length
            px = int(x + dx + bend * k * t)
            py = int(base + dy - k)
            tone = LEAF_WARM[min(8, level - 1 + int(t * 3.4))]
            img.set(px, py, tone)
            if t < 0.45:
                img.set(px + 1, py, LEAF_WARM[level - 2])
    return _frame(img, x)


def flower_patch(seed, petals, count, width):
    rng = random.Random(seed)
    img, x, base = _canvas()
    for dx in range(-width // 3, width // 3 + 1, 4):
        _leaf(img, rng, x + dx + rng.uniform(-1, 1), base - 3 + rng.uniform(-1, 1), LEAF_WARM, rng.choice((3, 4)))
        _leaf(img, rng, x + dx * 0.6, base - 6 + rng.uniform(-1, 1), LEAF_WARM, rng.choice((4, 5)))
    heads = []
    for i in range(count):
        px = x - width * 0.42 + width * 0.84 * (i + rng.random() * 0.5) / count
        heads.append((int(px), int(base - rng.uniform(5, 13))))
    for px, py in sorted(heads, key=lambda p: p[1]):
        img.line(px, py, px, base - 3, LEAF_WARM[3])
        img.stamp((".aa..", "aaoab", "aooab", ".abb.", "..b.."), px - 2, py - 2,
                  {"a": petals[0], "b": petals[1], "o": BLOOM[3]})
    return _frame(img, x)


def build():
    """Todos os quadros, em ordem estável."""
    berry = ((0, 0, BERRY[1]), (1, 0, BERRY[1]), (0, 1, BERRY[0]), (1, 1, BERRY[0]), (0, 0, BERRY[2]))
    blossom = ((0, 0, BLOOM[2]), (-1, 0, BLOOM[1]), (1, 0, BLOOM[1]), (0, -1, BLOOM[2]), (0, 1, BLOOM[0]))
    return {
        "oak-great": oak(11, LEAF, 72, 140, 30, lean=-3),
        "oak-broad": oak(23, LEAF, 52, 112, 17, lean=4),
        "oak-light": oak(37, LEAF_WARM, 45, 102, 14, lean=-5),
        "oak-broad-b": oak(29, LEAF, 49, 106, 16, lean=-6),
        "oak-light-b": oak(43, LEAF_WARM, 41, 96, 13, lean=7),
        "tree-young": young_tree(41),
        "pine-tall": pine(53, 126, 34),
        "pine-small": pine(59, 96, 27),
        "tree-dead": dead_tree(61),
        "thicket-wide": thicket(71, 80, 104, LEAF),
        "thicket-small": thicket(79, 60, 86, LEAF),
        "bush-round": bush(83, LEAF, 23, 17),
        "bush-berry": bush(89, LEAF_WARM, 21, 15, dots=berry, count=9),
        "bush-bloom": bush(97, LEAF, 27, 19, dots=blossom, count=11),
        "rock-boulder": rocks(101, ((8, 8, 24, 44), (-19, 0, 17, 25), (20, 0, 13, 17)), 34),
        "rock-cluster": rocks(103, ((-10, 5, 17, 24), (13, 2, 15, 19), (-1, 0, 9, 11)), 18),
        "rock-tall": rocks(107, ((0, 0, 15, 40), (13, 0, 8, 12)), 16),
        "log": log(109),
        "stump": stump(113),
        "fence": fence(127),
        "signpost": signpost(131),
        "shrine": shrine(137),
        "pillar": pillar(139),
        "banner": banner(149),
        "tallgrass-wide": tall_grass(151, 30, 22, 46),
        "tallgrass-small": tall_grass(157, 18, 16, 24),
        "flowers-white": flower_patch(163, (BLOOM[2], BLOOM[1]), 6, 32),
        "flowers-blue": flower_patch(167, (BLOOM[5], BLOOM[4]), 4, 24),
    }
