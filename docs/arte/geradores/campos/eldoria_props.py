"""Objetos da Orla do Bosque e do Matagal Sussurrante, sobre as primitivas de `props.py` (que só são importadas).

Como em `props.py`, o centro da base no chão é o meio da borda inferior do quadro; a luz vem do alto à esquerda.
"""
import math
import random

import props
from pixel import Image, pick, ramp, value_noise
from props import LEAF, LEAF_WARM, STONE, TRUNK, _frame, _leaf, _moss, _rock_shape, _with_outline, block, canopy, limb, outline

LEAF_DEEP = ramp("#061218 #0a2029 #102f34 #17423b #21573f #306c41 #468143 #669646 #8cab4c")
BARK_OLD = ramp("#150f12 #271b1c #3d2b27 #573e30 #75563a #957349 #b39260")
BRAMBLE = ramp("#1d1014 #361f23 #54332f #7a5540 #ab845a")
BRAMBLE_LEAF = ramp("#0b1a18 #13302a #1f4a33 #32653a #4d7f3d #739644")
BERRY_DARK = ramp("#1a0e2a #3b1f55 #6d3b86 #a772b8")
RUNE = ramp("#1f4a50 #4f9d97 #b4ecd8")
CLOTH = ramp("#4a1418 #7d2420 #ab3b2b #d4623c")
CAP_RED = ramp("#3d1018 #6b1c22 #99302a #c24c30 #e17842 #f0ad66")
CAP_TAN = ramp("#3a2418 #5e3c22 #86592e #ab7d40 #cda45c #e7c983")
CAP_GLOW = ramp("#0b3038 #135860 #1f8880 #3fbb9e #7fe4bc #cdfbe0")
STEM = ramp("#6b6050 #9a8f73 #c6bb98 #e8e0bf")
WEB = ramp("#465759 #6f8583 #9cb0ab #cbd9d0")
CANVAS_CLOTH = ramp("#2b2218 #4a3a26 #6b5636 #8c744a #ac945f")

props._FOLIAGE.update(LEAF_DEEP, BRAMBLE_LEAF, BRAMBLE, BERRY_DARK)
_LIGHT = (-0.55, -0.83)


def canvas():
    """Tela de desenho maior que a de `props.py`, para árvores altas."""
    return Image(280, 230), 140, 214


def tube(img, points, r0, r1, colors, seed=0, grain=True):
    """Cilindro curvo (raiz, galho, cipó): Bézier por `points`, raio de `r0` a `r1`, sombreado pela normal."""
    def bezier(t):
        layer = list(points)
        while len(layer) > 1:
            layer = [((1 - t) * ax + t * bx, (1 - t) * ay + t * by) for (ax, ay), (bx, by) in zip(layer, layer[1:])]
        return layer[0]

    length = sum(math.dist(a, b) for a, b in zip(points, points[1:]))
    steps = max(8, int(length * 1.6))
    best = {}
    for i in range(steps + 1):
        t = i / steps
        cx, cy = bezier(t)
        r = r0 + (r1 - r0) * t
        for y in range(int(cy - r) - 1, int(cy + r) + 2):
            for x in range(int(cx - r) - 1, int(cx + r) + 2):
                dx, dy = (x + 0.5 - cx) / r, (y + 0.5 - cy) / r
                d = math.hypot(dx, dy)
                if d <= 1 and d < best.get((x, y), (9,))[0]:
                    best[x, y] = (d, dx, dy)
    for (x, y), (_, dx, dy) in best.items():
        light = dx * _LIGHT[0] + dy * _LIGHT[1]
        level = int(math.floor(2.7 + light * 2.3))
        if grain:
            noise = value_noise((x + y * 0.35) / 2.1, (y - x * 0.2) / 5.0, seed)
            level += -1 if noise > 0.68 else 1 if noise < 0.24 else 0
        img.set(x, y, pick(colors, level))


# --- árvores -----------------------------------------------------------------

def tall_tree(seed, colors, spread, height, width, lean=0.0, bole=0.52):
    """Árvore de bosque: fuste longo e limpo, copa alta e estreita."""
    rng = random.Random(seed)
    img, x, base = canvas()
    crown_y = base - height + spread * 0.86
    props.trunk(img, x, base, height * bole + 6, width, rng, lean=lean)
    top_x, top_y = x + lean, base - height * bole
    limb(img, top_x, top_y + 8, x + lean - spread * 0.5, crown_y + spread * 0.1, width * 0.6, 3)
    limb(img, top_x, top_y + 6, x + lean + spread * 0.55, crown_y - spread * 0.05, width * 0.5, 3)
    limb(img, top_x, top_y + 4, x + lean * 1.3, crown_y - spread * 0.3, width * 0.6, 3)
    limb(img, x + lean * 0.4, base - height * bole * 0.62, x + lean * 0.4 - width * 1.5, base - height * bole * 0.78, 4, 2)
    cx, s = x + lean, spread
    lobes = [
        (cx - s * 0.05, crown_y - s * 0.52, s * 0.56, s * 0.34),
        (cx + s * 0.38, crown_y - s * 0.24, s * 0.52, s * 0.32),
        (cx - s * 0.46, crown_y - s * 0.16, s * 0.52, s * 0.34),
        (cx + s * 0.02, crown_y + s * 0.02, s * 0.62, s * 0.38),
        (cx - s * 0.48, crown_y + s * 0.34, s * 0.44, s * 0.27),
        (cx + s * 0.52, crown_y + s * 0.26, s * 0.42, s * 0.28),
    ]
    lobes = [(a + rng.uniform(-4, 4), b + rng.uniform(-3, 3), c, d) for a, b, c, d in lobes]
    canopy(img, lobes, colors, rng)
    return _frame(img, x)


def _roots(img, rng, x, base, width, seed, colors=BARK_OLD):
    for side, reach, drop, thick in ((-1, 1.7, 1, 0.34), (1, 1.6, 0, 0.32), (-1, 0.9, 4, 0.26), (1, 0.8, 5, 0.24)):
        end = x + side * width * reach * rng.uniform(0.85, 1.1)
        tube(img, ((x + side * width * 0.12, base - width * 0.9), (x + side * width * 0.55, base - width * 0.22),
                   (end, base - 2 + drop * 0.5)), width * thick, 2.0, colors, seed + side + drop)


def vines(img, rng, x0, x1, y0, count, longest):
    """Cipós e barbas de musgo pendendo sob a copa."""
    for _ in range(count):
        x = rng.uniform(x0, x1)
        y = y0 + rng.uniform(-10, 6)
        while not img.get(int(x), int(y)) and y > y0 - 40:
            y -= 1
        length = rng.randrange(longest // 2, longest)
        phase = rng.uniform(0, 6)
        for i in range(length):
            px = int(x + math.sin(i / 5 + phase) * 1.3)
            img.set(px, int(y + i), pick(LEAF_WARM, 3 if i < length * 0.6 else 4))
            if i % 4 == 2:
                img.set(px + (1 if i % 8 == 2 else -1), int(y + i), LEAF_WARM[4])


def gnarled_tree(seed, colors, spread, height, width, lean=0.0, hollow=False, moss=True):
    """Árvore velha e retorcida do matagal: tronco grosso, raízes abertas, copa baixa e barbas de musgo."""
    rng = random.Random(seed)
    img, x, base = canvas()
    crown_y = base - height + spread * 0.66
    fork = base - height * 0.40
    _roots(img, rng, x, base, width, seed)
    tube(img, ((x, base - width * 0.52), (x - lean * 1.4, base - height * 0.22), (x + lean, fork)), width * 0.52, width * 0.34,
         BARK_OLD, seed)
    for dx, dy, r in ((-0.62, 0.08, 0.20), (0.60, -0.02, 0.19), (0.06, -0.34, 0.20)):
        tube(img, ((x + lean, fork + 6), (x + lean + spread * dx * 0.4, fork - height * 0.16),
                   (x + lean + spread * dx, crown_y + spread * dy)), width * r * 1.4, 2.5, BARK_OLD, seed + int(dx * 10))
    if hollow:
        img.ellipse(x - 1, base - height * 0.22, width * 0.20, width * 0.38, BARK_OLD[0])
        img.ellipse(x - 1, base - height * 0.22 + 2, width * 0.12, width * 0.24, props.OUTLINE_WOOD)
        for k in range(int(width * 0.5)):
            img.set(int(x - width * 0.22 + k * 0.12), int(base - height * 0.22 - width * 0.34 + k), BARK_OLD[5])
        for side in (-1, 1):
            img.ellipse(x - 1 + side * width * 0.19, base - height * 0.335, 2.6, 1.8, BARK_OLD[0])
    cx, s = x + lean, spread
    lobes = [
        (cx - s * 0.16, crown_y - s * 0.34, s * 0.50, s * 0.30),
        (cx + s * 0.34, crown_y - s * 0.24, s * 0.46, s * 0.30),
        (cx - s * 0.62, crown_y + s * 0.00, s * 0.40, s * 0.28),
        (cx + s * 0.64, crown_y + s * 0.06, s * 0.38, s * 0.27),
        (cx + s * 0.02, crown_y - s * 0.08, s * 0.52, s * 0.32),
        (cx - s * 0.36, crown_y + s * 0.18, s * 0.36, s * 0.24),
        (cx + s * 0.34, crown_y + s * 0.20, s * 0.34, s * 0.23),
    ]
    lobes = [(a + rng.uniform(-3, 3), b + rng.uniform(-3, 3), c, d) for a, b, c, d in lobes]
    canopy(img, lobes, colors, rng, bias=-0.15)
    if moss:
        vines(img, rng, cx - s * 0.85, cx + s * 0.85, crown_y + s * 0.32, int(s / 6), int(s * 0.55))
    return _frame(img, x)


# --- Orla: espinheiros, samambaias e marcos -------------------------------------

def bramble(seed, half, height, berries=10):
    """Espinheiro: varas arqueadas e abertas, com espinhos, poucas folhas e amoras, sobre um pé de folhagem escura."""
    rng = random.Random(seed)
    img, x, base = canvas()
    canopy(img, [(x - half * 0.36, base - height * 0.2, half * 0.42, height * 0.22),
                 (x + half * 0.34, base - height * 0.2, half * 0.42, height * 0.22)],
           BRAMBLE_LEAF, rng, bias=-1.0, step=4, sparkle=False)
    count = max(5, int(half / 4.6))
    for i in range(count):
        side = 1 if i % 2 else -1
        start = x - side * rng.uniform(0.0, 0.3) * half
        end = x + side * rng.uniform(0.55, 1.15) * half
        peak = height * (0.55 + 0.6 * ((i * 0.618) % 1.0))
        a, b, c = (start, base - 2), (start + (end - start) * 0.4, base - peak * 1.9), (end, base - rng.uniform(1, 9))
        tube(img, (a, b, c), 2.0, 0.9, BRAMBLE, seed + i, grain=False)
        for k, t in enumerate((0.2, 0.33, 0.46, 0.59, 0.72, 0.85)):
            px = (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * b[0] + t * t * c[0]
            py = (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * b[1] + t * t * c[1]
            turn = 1 if (k + i) % 2 else -1
            img.set(int(px + turn), int(py - 2), BRAMBLE[4])
            img.set(int(px + turn * 2), int(py - 3), BRAMBLE[3])
            if rng.random() < 0.3:
                _leaf(img, rng, px - turn * 3, py + 2, BRAMBLE_LEAF, rng.choice((3, 4, 5)))
    placed = 0
    for _ in range(600):
        px, py = int(x + rng.uniform(-0.8, 0.8) * half), int(base - rng.uniform(0.1, 0.8) * height)
        if placed < berries and img.get(px, py) and img.get(px + 1, py + 2):
            img.stamp((".bc", "bba", "aa."), px, py, {"a": BERRY_DARK[0], "b": BERRY_DARK[1], "c": BERRY_DARK[3]})
            placed += 1
    return _frame(img, x)


def fern(seed, radius, level=4):
    """Samambaia rasteira: poucas frondes em arco, com folíolos aos pares."""
    rng = random.Random(seed)
    img, x, base = canvas()
    count = 7 if radius > 20 else 5
    angles = [math.pi * (1.04 + 0.92 * i / (count - 1)) + rng.uniform(-0.08, 0.08) for i in range(count)]
    for angle in sorted(angles, key=lambda a: -abs(a - math.pi * 1.5)):
        length = radius * rng.uniform(0.8, 1.05)
        tone = level + rng.choice((-1, 0, 0))
        for k in range(int(length)):
            t = k / length
            px = x + math.cos(angle) * k
            py = base - 3 + math.sin(angle) * k * 1.05 + (t * t) * radius * 0.62
            img.set(int(px), int(py), pick(LEAF_WARM, tone - 1))
            if k % 3 == 1 and k > 2:
                size = max(1, int((1 - t) * radius / 5.5) + 1)
                dx, dy = -math.sin(angle), math.cos(angle)
                for s in range(1, size + 1):
                    for way in (-1, 1):
                        qx, qy = int(px + dx * s * way + math.cos(angle) * s * 0.6), int(py + dy * s * way * 0.8)
                        img.set(qx, qy, pick(LEAF_WARM, tone + (1 if way * dy < 0 else 0)))
    return _frame(img, x)


def _glyph(img, x, y, kind):
    shapes = (("..a..", ".a.a.", "a.a.a", "..a..", "..a..", ".a.a."),
              ("a...a", ".a.a.", "..a..", "aaaaa", "..a..", "..a.."),
              (".aaa.", "a...a", "a.a.a", "a...a", ".aaa.", "..a.."))
    rows = shapes[kind % 3]
    img.stamp(rows, x - 2, y + 1, {"a": STONE[5]})
    img.stamp(rows, x - 2, y, {"a": STONE[0]})


def menhir(seed, half, height, lean=0, glyph=0, broken=False, lit=False):
    """Marco antigo em pé: faces facetadas, inscrição entalhada, musgo e pedras na base."""
    rng = random.Random(seed)
    img, x, base = canvas()

    def stone(layer):
        top = base - height
        cap = ((x - half * 0.62 + lean, top + 8), (x - half * 0.1 + lean, top + (10 if broken else 0)),
               (x + half * 0.35 + lean, top + (2 if broken else 4)), (x + half * 0.7 + lean, top + 13))
        ridge = x + half * 0.42
        layer.poly(((x - half, base - 2), *cap, (x + half * 0.92, base - height * 0.45), (x + half, base - 2),
                    (x, base + 1)), STONE[3])
        layer.poly((cap[3], (x + half * 0.92, base - height * 0.45), (x + half, base - 2), (ridge, base),
                    (ridge + lean * 0.6, cap[2][1] + 7), cap[2]), STONE[1])
        layer.poly(((x - half, base - 2), cap[0], cap[1], (x - half * 0.45 + lean * 0.6, top + 16),
                    (x - half * 0.55, base - 3)), STONE[4])
        for a, b in zip(cap, cap[1:]):
            layer.line(a[0], a[1] + 1, b[0], b[1] + 1, STONE[5])
        for _ in range(int(half * height / 30)):
            px, py = int(x + rng.uniform(-0.9, 0.9) * half), int(base - rng.random() * height)
            near = layer.get(px, py)
            if near in STONE[1:5]:
                tone = STONE[STONE.index(near) + rng.choice((-1, 1))]
                layer.set(px, py, tone)
                layer.set(px + 1, py, tone)

    _with_outline(img, stone)
    mid = int(x + lean * 0.5 - half * 0.08)
    _glyph(img, mid, int(base - height * 0.68), glyph)
    if height > 40:
        _glyph(img, mid, int(base - height * 0.44), glyph + 1)
    if lit:
        for y in range(int(base - height * 0.68), int(base - height * 0.68) + 6):
            for px in range(mid - 2, mid + 3):
                if img.get(px, y) == STONE[0]:
                    img.set(px, y, RUNE[1 if (px + y) % 3 else 2])
    _moss(img, rng, x - half * 0.4, base - height * 0.82 if not broken else base - height * 0.7, half, 5, int(half * 1.6))
    _moss(img, rng, x + half * 0.2, base - 8, half, 6, int(half * 2.4))
    for dx, size in ((-half - 3, 5), (half + 2, 6), (half * 0.3, 4)):
        _with_outline(img, lambda layer, dx=dx, size=size: _rock_shape(layer, x + dx, base, size, size * 1.1, rng))
    return _frame(img, x)


def cairn(seed):
    """Monte de pedras de sinalização."""
    rng = random.Random(seed)
    img, x, base = canvas()
    for dx, lift, rx, height in ((-11, 0, 11, 13), (10, 0, 12, 14), (-1, 3, 13, 15), (-6, 13, 9, 11), (6, 14, 8, 10),
                                 (0, 22, 8, 10), (-1, 30, 5, 8)):
        _with_outline(img, lambda layer, d=(dx, lift, rx, height): _rock_shape(layer, x + d[0], base - d[1], d[2], d[3], rng))
    _moss(img, rng, x - 8, base - 9, 14, 6, 18)
    return _frame(img, x)


def marker_post(seed):
    """Estaca de divisa com faixas de pano desbotadas e uma lanterna apagada."""
    rng = random.Random(seed)
    img, x, base = canvas()
    props._post(img, x, base, 62, 6, lean=2)
    props._plank(img, ((x - 8, base - 55), (x + 16, base - 57), (x + 16, base - 53), (x - 8, base - 51)), 3, rng)
    for start, length, sway in ((x + 8, 24, 1.0), (x + 13, 17, -1.0)):
        for i in range(length):
            px = start + int(math.sin(i / 4.5) * 2.4 * sway)
            for w in range(4 - (i > length - 4) * 2):
                img.set(px + w, base - 53 + i, CLOTH[2 if w < 2 else 1])
            img.set(px, base - 53 + i, CLOTH[3 if i % 6 < 3 else 2])
    for dx, size in ((-6, 7), (7, 6)):
        _rock_shape(img, x + dx, base, size, size, rng)
    return _frame(img, x)


def old_gate(seed):
    """Restos de um pórtico: pilar com o arranque do arco, coto do outro pilar, pedras caídas e hera."""
    rng = random.Random(seed)
    img, x, base = canvas()

    def pillar(layer, left, rows):
        for row in range(rows):
            top = base - 17 - row * 11
            shift = 3 if row % 2 else 0
            block(layer, left + shift, top, 11, 8, rng, top=3)
            block(layer, left + 11 + shift, top, 11 - shift, 8, rng, top=3)

    _with_outline(img, lambda layer: block(layer, x - 52, base - 9, 30, 5, rng, top=4))
    _with_outline(img, lambda layer: block(layer, x + 22, base - 9, 30, 5, rng, top=4))
    _with_outline(img, lambda layer: pillar(layer, x - 48, 6))
    _with_outline(img, lambda layer: pillar(layer, x + 26, 4))
    _with_outline(img, lambda layer: block(layer, x - 51, base - 77, 28, 3, rng, top=4))

    # Aduelas do arco: sobem do pilar esquerdo, passam o fecho e quebram.
    cx, cy, inner, outer = x, base - 74, 26, 46
    for i, (start, end) in enumerate(((180, 201), (202, 223), (224, 245), (246, 267), (268, 289), (290, 308))):
        def stone(layer, i=i, start=start, end=end):
            def point(angle, radius):
                return (cx + math.cos(math.radians(angle)) * radius, cy + math.sin(math.radians(angle)) * radius * 0.86)

            reach = outer + (4 if i == 3 else 0) - (7 if i == 5 else 0)
            quad = (point(start, inner), point(start, reach), point(end, reach), point(end, inner))
            layer.poly(quad, STONE[4 if i < 3 else 3])
            layer.line(*quad[1], *quad[2], STONE[6 if i < 3 else 5])
            layer.line(*quad[3], *quad[0], STONE[2])

        _with_outline(img, stone)
    _glyph(img, x - 1, int(base - 111), 0)
    for px, py, w in ((4, 0, 13), (-12, 2, 11)):
        _with_outline(img, lambda layer, px=px, py=py, w=w: block(layer, x + px, base - 12 + py, w, 5, rng, top=4))
    for px, py, length, spread in ((-44, -84, 56, 4), (-30, -102, 30, 5), (38, -52, 34, 3), (-16, -108, 18, 3)):
        props.ivy(img, rng, x + px, base + py, length, spread)
    canopy(img, [(x - 46, base - 6, 12, 8), (x + 47, base - 6, 11, 8), (x - 20, base - 4, 8, 5)], LEAF, rng, step=3,
           sparkle=False)
    return _frame(img, x)


def wall_ruin(seed, columns=(3, 2, 3, 1, 1)):
    """Trecho baixo de muro antigo, caído aos poucos."""
    rng = random.Random(seed)
    img, x, base = canvas()
    left = x - len(columns) * 8

    def stones(layer):
        for column, rows in enumerate(columns):
            for row in range(rows):
                block(layer, left + column * 16 + (3 if row % 2 else 0), base - 12 - row * 9, 14, 6, rng, top=3)

    _with_outline(img, stones)
    _with_outline(img, lambda layer: _rock_shape(layer, left + len(columns) * 16 - 3, base, 7, 8, rng))
    _moss(img, rng, x - 14, base - 22, 22, 6, 34)
    props.ivy(img, rng, left + 6, base - 26, 22, 3)
    return _frame(img, x)


# --- Matagal: raízes, teias, cogumelos e acampamento ------------------------------

def root_arch(seed, half, height, flip=False):
    """Raiz grossa que serpenteia pelo chão em duas corcovas, afinando até sumir na terra."""
    rng = random.Random(seed)
    img, x, base = canvas()
    s = -1 if flip else 1
    path = ((x - s * half, base - 4), (x - s * half * 0.55, base - height * 2.1), (x - s * half * 0.05, base + height * 0.45),
            (x + s * half * 0.42, base - height * 1.55), (x + s * half, base - 2))
    tube(img, ((x - s * half * 0.72, base - height * 0.55), (x - s * half * 0.45, base), (x - s * half * 0.1, base - 2)),
         height * 0.14, 1.2, BARK_OLD, seed + 9)
    tube(img, ((x + s * half * 0.3, base - height * 0.5), (x + s * half * 0.6, base - 1), (x + s * half * 0.82, base - 3)),
         height * 0.12, 1.2, BARK_OLD, seed + 11)
    tube(img, path, height * 0.34, height * 0.07, BARK_OLD, seed)
    _moss(img, rng, x - s * half * 0.5, base - height * 0.95, half * 0.45, 5, int(half * 1.1))
    _moss(img, rng, x + s * half * 0.38, base - height * 0.72, half * 0.3, 4, int(half * 0.6))
    return _frame(img, x)


def broken_stump(seed, width, height):
    """Toco alto e lascado, oco, com raízes abertas e musgo."""
    rng = random.Random(seed)
    img, x, base = canvas()
    _roots(img, rng, x, base, width, seed)
    props.trunk(img, x, base - 2, height, width, rng, colors=BARK_OLD, roots=False)
    top, half = base - 2 - height, width * 0.33
    img.ellipse(x, top + 3, half, half * 0.45, BARK_OLD[5])
    img.ellipse(x, top + 4, half * 0.62, half * 0.28, BARK_OLD[0])
    for dx, tall, wide in ((-half * 0.8, 17, 6), (-half * 0.1, 8, 5), (half * 0.65, 12, 6)):
        img.poly(((x + dx - wide / 2, top + 3), (x + dx + rng.uniform(-2, 2), top + 2 - tall), (x + dx + wide / 2, top + 3)),
                 BARK_OLD[3])
        img.line(x + dx - wide / 2, top + 2, x + dx, top + 2 - tall, BARK_OLD[5])
    _moss(img, rng, x - half, top + height * 0.45, half, height * 0.3, 26)
    _moss(img, rng, x + half * 0.3, base - 8, width * 0.6, 4, 14)
    return _frame(img, x)


def web(img, hub, rim, seed, rings=4, sag=0.82):
    """Teia: raios do centro até `rim` e voltas frouxas entre eles. Desenhada depois do contorno do suporte."""
    rng = random.Random(seed)
    hx, hy = hub
    for px, py in rim:
        img.line(hx, hy, px, py, WEB[1])
    for ring in range(1, rings + 1):
        t = ring / rings * 0.92
        nodes = [(hx + (px - hx) * t * rng.uniform(0.9, 1.08), hy + (py - hy) * t * rng.uniform(0.9, 1.08))
                 for px, py in rim]
        for i, a in enumerate(nodes):
            b = nodes[(i + 1) % len(nodes)]
            mid = (hx + ((a[0] + b[0]) / 2 - hx) * sag, hy + ((a[1] + b[1]) / 2 - hy) * sag)
            tone = WEB[2] if (a[0] + b[0]) / 2 < hx else WEB[1]
            img.line(a[0], a[1], mid[0], mid[1], tone)
            img.line(mid[0], mid[1], b[0], b[1], tone)
    img.ellipse(hx, hy, 2.0, 1.6, WEB[2])
    for _ in range(5):
        i = rng.randrange(len(rim))
        t = rng.uniform(0.35, 0.8)
        img.set(int(hx + (rim[i][0] - hx) * t), int(hy + (rim[i][1] - hy) * t), WEB[3])


def web_span(seed, half, height):
    """Teia esticada entre dois galhos secos."""
    rng = random.Random(seed)
    img, x, base = canvas()
    for side, tall in ((-1, height), (1, height * rng.uniform(0.82, 0.95))):
        foot = x + side * half
        tube(img, ((foot + side * 4, base - 2), (foot - side * 3, base - tall * 0.55), (foot + side * 2, base - tall)),
             5.4, 1.8, BARK_OLD, seed + side)
        tube(img, ((foot, base - tall * 0.66), (foot + side * 9, base - tall * 0.78), (foot + side * 13, base - tall * 0.96)),
             2.4, 1.0, BARK_OLD, seed + 7)
        tube(img, ((foot, base - 8), (foot - side * 8, base - 5), (foot - side * 13, base - 1)), 3.0, 1.0, BARK_OLD, seed + 8)
    outline(img)
    rim = ((x - half + 1, base - height + 3), (x - 4, base - height * 0.94), (x + half - 1, base - height * 0.83),
           (x + half - 3, base - height * 0.52), (x + half * 0.7, base - 13), (x - 2, base - 7),
           (x - half * 0.8, base - 14), (x - half + 2, base - height * 0.55))
    web(img, (x - 3, base - height * 0.55), rim, seed, rings=5)
    _moss(img, rng, x - half, base - 9, 7, 5, 8)
    return _frame_keep(img, x)


def _frame_keep(img, anchor_x):
    """Como `_frame`, sem novo contorno (a teia ficaria pesada)."""
    left, top, right, bottom = img.bbox()
    half = max(anchor_x - left, right - anchor_x)
    out = Image(half * 2, bottom - top)
    out.paste(img, half - anchor_x, -top)
    return out


def egg_nest(seed):
    """Ninho de ovos e casulos presos em fios sobre uma pedra."""
    rng = random.Random(seed)
    img, x, base = canvas()
    _with_outline(img, lambda layer: _rock_shape(layer, x - 12, base - 2, 15, 22, rng))
    for dx, dy, rx, ry in ((6, -12, 9, 11), (18, -7, 7, 8), (-3, -7, 6, 7), (11, -25, 6, 9), (-14, -23, 5, 6)):
        def egg(layer, dx=dx, dy=dy, rx=rx, ry=ry):
            layer.ellipse(x + dx, base + dy, rx, ry, WEB[0])
            layer.ellipse(x + dx - 1, base + dy - 1, rx * 0.74, ry * 0.76, WEB[1])
            layer.ellipse(x + dx - 2, base + dy - 2.5, rx * 0.34, ry * 0.36, WEB[2])
            for k in range(-int(rx) + 2, int(rx) - 1, 4):
                layer.line(x + dx + k, base + dy - ry * 0.6, x + dx + k + 3, base + dy + ry * 0.5, WEB[0])

        _with_outline(img, egg)
    for ax, ay, bx, by in ((-30, -1, -6, -30), (-14, -34, 12, -34), (12, -35, 30, -2), (-20, -12, 4, -14), (16, -14, 34, -1)):
        img.line(x + ax, base + ay, x + bx, base + by, WEB[1])
    return _frame_keep(img, x)


def mushroom(img, rng, x, base, radius, tall, caps, spots=True):
    """Um cogumelo: haste clara levemente curva e chapéu abaulado com lâminas na borda."""
    def draw(layer):
        lean = rng.uniform(-3, 3)
        for k in range(int(tall)):
            t = k / tall
            half = radius * 0.24 * (1.25 - t * 0.35) + (1.5 if t < 0.12 else 0)
            cx = x + lean * t * t
            for px in range(int(cx - half), int(cx + half) + 1):
                u = (px + 0.5 - cx) / max(1.0, half)
                layer.set(px, base - k, STEM[3 if u < -0.4 else 2 if u < 0.3 else 1])
        cx, cy = x + lean, base - tall
        ry = radius * 0.68
        for y in range(int(cy - ry) - 1, int(cy + ry * 0.34) + 2):
            for px in range(int(cx - radius) - 1, int(cx + radius) + 2):
                dx = (px + 0.5 - cx) / radius
                dy = (y + 0.5 - cy) / (ry if y < cy else ry * 0.34)
                if dx * dx + dy * dy > 1:
                    continue
                if y > cy + 1:
                    layer.set(px, y, STEM[1 if px % 3 else 0])
                    continue
                light = -dx * 0.55 - (y + 0.5 - cy) / ry * 0.85
                layer.set(px, y, pick(caps, int(math.floor(1.7 + light * 2.6))))
        if spots:
            for _ in range(int(radius / 2)):
                a, r = rng.uniform(math.pi * 1.05, math.pi * 1.95), rng.uniform(0.2, 0.75)
                px, py = int(cx + math.cos(a) * radius * r), int(cy + math.sin(a) * ry * r)
                if layer.get(px, py) and layer.get(px + 1, py + 1):
                    layer.stamp(("ab", "bb"), px, py, {"a": caps[-1], "b": caps[-2]})

    _with_outline(img, draw)


def shrooms(seed, pieces, caps, spots=True):
    """Touceira de cogumelos grandes. `pieces`: (dx, subida, raio, altura), do fundo para a frente."""
    rng = random.Random(seed)
    img, x, base = canvas()
    for dx, lift, radius, tall in pieces:
        mushroom(img, rng, x + dx, base - lift, radius, tall, caps, spots)
    for dx in range(-22, 24, 6):
        _leaf(img, rng, x + dx, base - 2 + rng.uniform(-1, 1), LEAF_WARM, rng.choice((2, 3, 4)))
    return _frame(img, x)


def small_shrooms(seed, caps, count, width):
    """Cogumelos miúdos, sem colisão."""
    rng = random.Random(seed)
    img, x, base = canvas()
    heads = sorted(((x - width / 2 + width * (i + rng.random() * 0.6) / count, base - rng.uniform(0, 4))
                    for i in range(count)), key=lambda p: p[1])
    for px, py in heads:
        mushroom(img, rng, int(px), int(py), rng.uniform(3.2, 5.2), rng.uniform(4, 9), caps, spots=False)
    return _frame(img, x)


def torn_tent(seed):
    """Barraca rasgada de um acampamento abandonado de salteadores."""
    rng = random.Random(seed)
    img, x, base = canvas()

    def cloth(layer):
        layer.poly(((x - 46, base - 3), (x - 12, base - 58), (x + 14, base - 4)), CANVAS_CLOTH[3])
        layer.poly(((x - 12, base - 58), (x + 22, base - 54), (x + 47, base - 8), (x + 14, base - 4)), CANVAS_CLOTH[2])
        layer.poly(((x - 25, base - 4), (x - 12, base - 40), (x - 1, base - 4)), CANVAS_CLOTH[0])
        layer.poly(((x - 12, base - 40), (x - 3, base - 26), (x - 1, base - 4)), CANVAS_CLOTH[1])
        layer.line(x - 45, base - 4, x - 12, base - 57, CANVAS_CLOTH[4])
        layer.line(x - 12, base - 57, x + 21, base - 53, CANVAS_CLOTH[4])
        for a, b in (((x - 4, base - 50), (x + 26, base - 7)), ((x + 9, base - 53), (x + 39, base - 10))):
            layer.line(a[0], a[1], b[0], b[1], CANVAS_CLOTH[1])
        layer.poly(((x + 22, base - 33), (x + 31, base - 29), (x + 27, base - 20), (x + 20, base - 24)), CANVAS_CLOTH[0])
        layer.poly(((x - 34, base - 26), (x - 27, base - 25), (x - 32, base - 17)), CLOTH[1])

    _with_outline(img, cloth)
    for px, lean in ((x - 12, -2), (x + 22, 3)):
        _with_outline(img, lambda layer, px=px, lean=lean: tube(layer, ((px, base - 54), (px + lean, base - 68)), 2.0, 1.6, TRUNK))
    img.line(x + 45, base - 9, x + 56, base - 1, CANVAS_CLOTH[4])
    img.line(x - 45, base - 5, x - 56, base - 1, CANVAS_CLOTH[4])
    return _frame(img, x)


def crates(seed):
    """Caixotes e um saco largados no acampamento."""
    rng = random.Random(seed)
    img, x, base = canvas()

    def crate(layer, left, bottom, size):
        layer.poly(((left, bottom - size), (left + size, bottom - size), (left + size, bottom), (left, bottom)), TRUNK[3])
        layer.poly(((left, bottom - size - 7), (left + size, bottom - size - 7), (left + size, bottom - size),
                    (left, bottom - size)), TRUNK[5])
        for y in range(int(bottom - size + 5), int(bottom), 6):
            layer.line(left, y, left + size - 1, y, TRUNK[2])
        layer.line(left, bottom - size, left, bottom - 1, TRUNK[4])
        layer.line(left + 1, bottom - 2, left + size - 2, bottom - size + 1, TRUNK[5])
        layer.line(left + size - 1, bottom - size, left + size - 1, bottom - 1, TRUNK[1])

    _with_outline(img, lambda layer: crate(layer, x - 24, base - 1, 22))
    _with_outline(img, lambda layer: crate(layer, x - 16, base - 29, 15))

    def sack(layer):
        layer.ellipse(x + 10, base - 11, 11, 11, CANVAS_CLOTH[2])
        layer.ellipse(x + 8, base - 13, 7, 7, CANVAS_CLOTH[3])
        layer.ellipse(x + 7, base - 15, 3, 3, CANVAS_CLOTH[4])
        layer.poly(((x + 7, base - 21), (x + 15, base - 27), (x + 16, base - 20)), CANVAS_CLOTH[3])
        layer.line(x + 6, base - 21, x + 14, base - 19, TRUNK[1])

    _with_outline(img, sack)
    _moss(img, rng, x - 18, base - 6, 9, 5, 8)
    return _frame(img, x)
