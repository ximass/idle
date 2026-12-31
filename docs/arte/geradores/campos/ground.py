"""Chão de Campos Verdes: relva em manchas calmas, trilhas, lagoa, canto pedregoso e sombras dos objetos."""
import math
import random

from pixel import PALETTE, Image, color_rgb, pick, ramp, value_noise
from props import LEAF, LEAF_WARM

GRASS = ramp("#3d5a2c #536f2b #6b7f2a #7f8c2a #8d972b #99a02d #a6a832 #bbb841")
DIRT = ramp("#4f3f24 #6c5429 #8a6a31 #a6813c #bb9448 #caa556 #dcbb70")
WATER = ramp("#0d2a35 #12404a #19555d #246a6c #38837a #5ca08c #9dcbb4")
STONE = ramp("#45423a #66614f #878066 #a69d7f #c4bb9a #dfd8b8")
PETAL = ramp("#f4efd6 #cfc8a6 #e8b834 #f2d97c #6a8fd0 #a7c2ee #c9503c #e88a6a")

# Lagoa no canto inferior esquerdo, escoando pela borda: elipses (cx, cy, rx, ry).
WATER_BLOBS = ((118, 950, 168, 82), (236, 984, 112, 54), (52, 905, 92, 56), (6, 868, 74, 34))


def _catmull(points, step=5.0):
    """Curva suave que passa pelos pontos, amostrada a cada `step` px."""
    out = []
    ext = (points[0], *points, points[-1])
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        count = max(2, int(math.dist(p1, p2) / step))
        for k in range(count):
            t = k / count
            out.append(tuple(
                0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t
                       + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t)
                for a in (0, 1)))
    out.append(points[-1])
    return out


class Ground:
    def __init__(self, width, height, seed):
        self.w, self.h, self.seed = width, height, seed
        self.img = Image(width, height)
        self.rng = random.Random(seed)
        self.level = bytearray(width * height)

    # --- relva ---------------------------------------------------------------

    def grass(self):
        w, h, seed = self.w, self.h, self.seed
        for y in range(h):
            for x in range(w):
                big = value_noise(x / 210, y / 150, seed + 1)
                mid = value_noise(x / 64, y / 44, seed + 2)
                fine = value_noise(x / 11, y / 7, seed + 3)
                v = 4.55 + (big - 0.5) * 2.4 + (mid - 0.5) * 1.15 + (fine - 0.5) * 0.42
                edge = min(x, y * 1.3, w - 1 - x, (h - 1 - y) * 1.3)
                if edge < 190:
                    v -= (1 - edge / 190) ** 1.4 * 3.1
                level = max(1, min(6, int(v)))
                self.level[y * w + x] = level
                self.img.px[y * w + x] = GRASS[level]

    TUFTS = (
        ("h...h.", ".l..l.", ".ml.lm", "..mmd.", "..dd.."),
        ("..h..", "h.l.h", ".lml.", ".dmd."),
        ("h..h", "l.l.", ".md."),
        ("l.l", ".m.", ".d."),
        (".h...h.", "..l.hl.", "h.ml.m.", ".lmmlm.", "..dddd."),
        ("l..", ".l.", "dm."),
        ("..l", ".l.", ".md"),
    )

    def tuft(self, x, y, level, kind=None):
        rows = self.TUFTS[self.rng.randrange(len(self.TUFTS)) if kind is None else kind]
        tones = {"d": pick(GRASS, level - 2), "m": pick(GRASS, level - 1),
                 "l": pick(GRASS, level + 1), "h": pick(GRASS, level + 2)}
        self.img.stamp(rows, x, y, tones)

    def texture(self, calm):
        """Capins desenhados à mão sobre a relva; `calm` são os centros das clareiras, com menos detalhe."""
        rng = self.rng
        for gy in range(0, self.h, 6):
            for gx in range(0, self.w, 7):
                if rng.random() < 0.30:
                    x, y = gx + rng.randrange(7), gy + rng.randrange(6)
                    level = self.level[min(self.h - 1, y) * self.w + min(self.w - 1, x)]
                    tone = pick(GRASS, level + rng.choice((-1, -1, 1)))
                    self.img.set(x, y, tone)
                    self.img.set(x, y + 1, tone)
        for gy in range(0, self.h, 11):
            for gx in range(0, self.w, 13):
                x, y = gx + rng.randrange(12), gy + rng.randrange(10)
                density = value_noise(x / 80, y / 60, self.seed + 9)
                chance = 0.07 + max(0.0, density - 0.36) * 1.3
                if any(math.hypot(x - cx, (y - cy) * 1.3) < 150 for cx, cy in calm):
                    chance *= 0.45
                if rng.random() < chance and x < self.w and y < self.h:
                    self.tuft(x, y, self.level[y * self.w + x])
        # Capim nas divisas entre os tons, para a mancha terminar em folhas e não em recorte.
        w = self.w
        seams = [(x, y) for y in range(2, self.h - 6) for x in range(2, w - 6)
                 if self.level[y * w + x] != self.level[(y + 1) * w + x]]
        for x, y in rng.sample(seams, len(seams) // 22):
            upper = self.level[y * w + x]
            self.tuft(x - 2, y - 2, upper, rng.choice((2, 3, 5, 6)))
        # Touceiras: vários capins juntos, longe das clareiras.
        placed = 0
        while placed < 230:
            x, y = rng.randrange(8, w - 20), rng.randrange(8, self.h - 20)
            if any(math.hypot(x - cx, (y - cy) * 1.3) < 130 for cx, cy in calm):
                continue
            placed += 1
            level = self.level[y * w + x]
            for dx, dy in sorted(((rng.randrange(-9, 10), rng.randrange(-5, 6)) for _ in range(rng.randrange(3, 7))),
                                 key=lambda p: p[1]):
                self.tuft(x + dx, y + dy, level - (1 if rng.random() < 0.3 else 0), rng.choice((0, 1, 2, 4)))

    def clover(self, spots):
        """Manchas de trevo e folhas rasteiras, um tom mais frio, em tufos fechados."""
        rng = self.rng
        for cx, cy, rx, ry in spots:
            for _ in range(int(rx * ry / 230) + 2):
                a, r = rng.uniform(0, math.tau), math.sqrt(rng.random())
                hx, hy = cx + math.cos(a) * r * rx, cy + math.sin(a) * r * ry
                leaves = sorted(((hx + rng.gauss(0, 5), hy + rng.gauss(0, 3)) for _ in range(rng.randrange(7, 16))),
                                key=lambda p: p[1])
                for x, y in leaves:
                    tone = rng.choice((0, 0, 1))
                    self.img.stamp((".bb.", "baab", ".aa.", "..c."), int(x), int(y),
                                   {"a": pick(LEAF, 4 + tone), "b": pick(LEAF, 5 + tone), "c": pick(LEAF, 2)})

    # --- trilhas -------------------------------------------------------------

    def trails(self, paths):
        """`paths`: (pontos, meia largura). Terra gasta de borda irregular, com capim avançando sobre ela."""
        near = {}
        for points, half in paths:
            samples = _catmull(points)
            for sx, sy in samples:
                width = half * (0.8 + 0.45 * value_noise(sx / 90, sy / 90, self.seed + 20))
                reach = int(width + 18)
                for y in range(max(0, int(sy) - reach), min(self.h, int(sy) + reach)):
                    for x in range(max(0, int(sx) - reach), min(self.w, int(sx) + reach)):
                        d = math.hypot(x - sx, (y - sy) * 1.18) - width
                        key = y * self.w + x
                        if d < 16 and d < near.get(key, (99,))[0]:
                            near[key] = (d, width)
        edge = []
        for key, (distance, width) in near.items():
            x, y = key % self.w, key // self.w
            d = (distance + (value_noise(x / 19, y / 14, self.seed + 21) - 0.5) * 17
                 + (value_noise(x / 5, y / 4, self.seed + 22) - 0.5) * 6)
            patch = value_noise(x / 26, y / 17, self.seed + 23) + (value_noise(x / 7, y / 5, self.seed + 24) - 0.5) * 0.45
            if d < -9:
                level = 5 if patch > 0.64 else 3 if patch < 0.33 else 4
                if abs(-d - width * 0.55) < 2.5 and value_noise(x / 30, y / 30, self.seed + 25) > 0.45:
                    level -= 1
                self.img.px[key] = DIRT[level]
            elif d < 0:
                self.img.px[key] = DIRT[3 if patch > 0.45 else 2]
                if d > -2.5:
                    edge.append((x, y))
            elif d < 8 and value_noise(x / 4.5, y / 3.5, self.seed + 26) > 0.42 + d * 0.045:
                self.img.px[key] = DIRT[2 if patch > 0.5 else 1] if d < 3 else GRASS[3]
        rng = self.rng
        edge.sort()
        for x, y in edge:
            if rng.random() < 0.085:
                self.tuft(x - 2, y - 3, self.level[y * self.w + x], rng.choice((1, 2, 3, 5, 6)))
        keys = sorted(k for k, v in near.items() if v[0] < -8)
        for key in rng.sample(keys, len(keys) // 260):
            self.pebble(key % self.w, key // self.w, rng.choice((0, 0, 0, 1)))

    PEBBLES = (
        (".ll.", "lmmd", ".dd."),
        (".lll..", "lmmmmd", "mmmmdd", ".dddd."),
        ("lm", "dd"),
    )

    def pebble(self, x, y, kind, tones=None):
        tones = tones or {"l": STONE[4], "m": STONE[3], "d": DIRT[1]}
        self.img.stamp(self.PEBBLES[kind], x, y, tones)

    def flagstone(self, cx, cy, rx, ry):
        """Laje gasta, meio enterrada: face plana, borda clara em cima e sombra embaixo."""
        rng = self.rng
        points = []
        for i in range(7):
            a = math.tau * i / 7 + rng.uniform(-0.25, 0.25)
            r = rng.uniform(0.82, 1.12)
            points.append((cx + math.cos(a) * rx * r, cy + math.sin(a) * ry * r))
        self.img.poly([(x, y + 2.5) for x, y in points], DIRT[1])
        self.img.poly(points, STONE[2])
        self.img.poly([(cx + (x - cx) * 0.78 - 1, cy + (y - cy) * 0.74 - 1) for x, y in points], STONE[3])
        top = sorted(points, key=lambda p: p[1])[:3]
        top.sort()
        for (x0, y0), (x1, y1) in zip(top, top[1:]):
            self.img.line(x0 + 1, y0 + 1, x1 - 1, y1 + 1, STONE[4])
        if rng.random() < 0.5:
            x, y = cx + rng.uniform(-3, 3), cy - ry * 0.4
            for _ in range(int(ry)):
                self.img.set(int(x), int(y), STONE[1])
                x += rng.choice((0, 1))
                y += 1

    def stepping_stones(self, points, first, last):
        """Lajes soltas ao longo de um trecho de trilha, em grupos de tamanhos diferentes."""
        rng = self.rng
        travelled = 0.0
        samples = _catmull(points)
        for (ax, ay), (bx, by) in zip(samples, samples[1:]):
            travelled -= math.hypot(bx - ax, by - ay)
            if travelled > 0 or not first <= by <= last:
                continue
            size = rng.choice((6, 9, 11, 14, 16))
            offset = rng.uniform(-9, 9)
            self.flagstone(bx + offset, by, size, size * rng.uniform(0.5, 0.64))
            if size < 12 and rng.random() < 0.7:
                side = -1 if offset > 0 else 1
                self.flagstone(bx + offset + side * (size + 9), by + rng.uniform(-5, 6), size * 0.7, size * 0.42)
            travelled = size * 1.5 + rng.uniform(4, 30)

    # --- canto pedregoso -------------------------------------------------------

    def rocky(self, blobs):
        rng = self.rng
        for cx, cy, rx, ry in blobs:
            for y in range(int(cy - ry - 12), min(self.h, int(cy + ry + 12))):
                for x in range(int(cx - rx - 12), min(self.w, int(cx + rx + 12))):
                    if x < 0 or y < 0:
                        continue
                    d = math.hypot((x - cx) / rx, (y - cy) / ry) + (value_noise(x / 21, y / 15, self.seed + 30) - 0.5) * 0.85
                    patch = value_noise(x / 13, y / 9, self.seed + 31)
                    if d < 0.72:
                        self.img.set(x, y, DIRT[3 if patch > 0.62 else 1 if patch < 0.3 else 2])
                    elif d < 1.0 and value_noise(x / 4, y / 3, self.seed + 32) > 0.25 + (d - 0.72) * 2:
                        self.img.set(x, y, DIRT[2 if patch > 0.5 else 1])
        placed = []
        for cx, cy, rx, ry in blobs:
            for _ in range(420):
                x, y = cx + rng.uniform(-0.8, 0.8) * rx, cy + rng.uniform(-0.8, 0.8) * ry
                size = rng.choice((8, 11, 14, 19, 27))
                if x > self.w or y > self.h or math.hypot((x - cx) / rx, (y - cy) / ry) > 0.85:
                    continue
                if any(math.hypot(x - a, (y - b) * 1.6) < (size + c) * 0.98 for a, b, c in placed):
                    continue
                placed.append((x, y, size))
        for x, y, size in sorted(placed, key=lambda p: p[1]):
            self.slab(x, y, size, size * rng.uniform(0.5, 0.68))
        for cx, cy, rx, ry in blobs:
            for _ in range(int(rx * ry / 420)):
                x, y = int(cx + rng.uniform(-1, 1) * rx), int(cy + rng.uniform(-1, 1) * ry)
                if rng.random() < 0.5:
                    self.pebble(x, y, rng.randrange(3))
                else:
                    self.tuft(x, y, rng.choice((2, 3, 4)), rng.choice((0, 2, 3, 4)))

    def slab(self, cx, cy, rx, ry):
        """Laje angulosa de rocha aflorada, com topo, quina iluminada, espessura e trincas."""
        rng = self.rng
        count = rng.choice((5, 6, 6, 7))
        start = rng.uniform(0, math.tau)
        points = [(cx + math.cos(start + math.tau * i / count) * rx * rng.uniform(0.75, 1.2),
                   cy + math.sin(start + math.tau * i / count) * ry * rng.uniform(0.75, 1.2)) for i in range(count)]
        self.img.poly([(x, y + 4) for x, y in points], STONE[0])
        self.img.poly([(x, y + 2) for x, y in points], STONE[1])
        face = 2 if rng.random() < 0.6 else 3
        self.img.poly(points, STONE[face])
        for i, (x0, y0) in enumerate(points):
            x1, y1 = points[(i + 1) % count]
            if (x1 - x0) > 0 and (y0 + y1) / 2 < cy + 1 or (y1 - y0) < 0 and (x0 + x1) / 2 < cx:
                self.img.line(x0, y0 + 1, x1, y1 + 1, STONE[face + 1])
        if rx > 10:
            x, y = cx + rng.uniform(-rx, rx) * 0.3, cy - ry * 0.7
            for _ in range(int(ry * 1.4)):
                self.img.set(int(x), int(y), STONE[1])
                self.img.set(int(x) + 1, int(y), STONE[face + 1])
                x += rng.choice((-1, 0, 1, 1))
                y += 1
            for _ in range(int(rx * ry / 24)):
                px, py = int(cx + rng.uniform(-0.6, 0.6) * rx), int(cy + rng.uniform(-0.6, 0.6) * ry)
                self.img.set(px, py, STONE[face - 1])
                self.img.set(px + 1, py, STONE[face - 1])

    # --- água ------------------------------------------------------------------

    def water_field(self, x, y):
        """Distância aproximada (px) até a margem; negativa dentro d'água."""
        d = 1e9
        for cx, cy, rx, ry in WATER_BLOBS:
            d = min(d, (math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * min(rx, ry))
        return d + (value_noise(x / 31, y / 23, self.seed + 40) - 0.5) * 15

    def water(self):
        rng = self.rng
        x1, y0 = 390, 790
        field = {}
        for y in range(y0, self.h):
            for x in range(0, x1):
                field[x, y] = self.water_field(x, y)
        for (x, y), d in field.items():
            wave = value_noise(x / 34, y / 3.2, self.seed + 41)
            if d < 0:
                depth = -d
                level = 5 if depth < 4 else 4 if depth < 11 else 3 if depth < 52 else 2
                if depth > 9 and wave > 0.74:
                    level += 1
                bank = field.get((x, y - 11), 1.0)
                if bank >= 0:
                    level = 0 if field.get((x, y - 5), 1.0) >= 0 else 1
                elif field.get((x, y + 3), -1.0) >= 0:
                    level = 6
                self.img.set(x, y, WATER[level])
            elif d < 11:
                grain = value_noise(x / 4, y / 3, self.seed + 42)
                if d < 6 + grain * 5:
                    level = 1 if d < 3 else 2 if d < 7 else 3
                    self.img.set(x, y, DIRT[level if grain < 0.62 else level + 1])
        shore = sorted(k for k, d in field.items() if 6 < d < 11)
        for x, y in rng.sample(shore, len(shore) // 34):
            self.tuft(x - 2, y - 3, 4, rng.choice((0, 1, 2, 4)))
        for x, y in rng.sample(shore, len(shore) // 120):
            self.pebble(x - 2, y, rng.randrange(2), {"l": STONE[4], "m": STONE[2], "d": STONE[0]})
        deep = sorted(k for k, d in field.items() if d < -16)
        for x, y in rng.sample(deep, len(deep) // 520):
            length = rng.randrange(4, 11)
            for i in range(length):
                if field.get((x + i, y), 1) < -5:
                    self.img.set(x + i, y, WATER[4 if 0 < i < length - 1 else 3])
        for x, y, r in ((74, 958, 11), (98, 972, 8), (210, 992, 10), (186, 1004, 7), (150, 930, 9)):
            self.lily(x, y, r)
        for x, y in ((24, 1002), (40, 1010), (286, 962), (300, 974), (58, 872), (196, 902)):
            self.reeds(x, y)

    def lily(self, x, y, r):
        self.img.ellipse(x + 1, y + 3, r, r * 0.55, WATER[1])
        self.img.ellipse(x, y, r, r * 0.55, LEAF[4])
        self.img.ellipse(x - 1, y - 1, r * 0.7, r * 0.36, LEAF_WARM[4])
        self.img.poly(((x, y), (x + r + 1, y - r * 0.4), (x + r + 1, y + r * 0.2)), WATER[3])
        if r > 9:
            self.img.stamp((".a.a.", "aaoaa", ".bab."), x - 4, y - 4, {"a": PETAL[0], "b": PETAL[1], "o": PETAL[2]})

    def reeds(self, x, y):
        rng = self.rng
        for i in range(11):
            bx = x + rng.randrange(-12, 13)
            length = rng.randrange(11, 25)
            lean = rng.uniform(-0.22, 0.22)
            by = y + rng.randrange(-3, 4)
            for k in range(length):
                self.img.set(int(bx + lean * k), by - k, LEAF_WARM[3 if k < length * 0.35 else 5 if k < length * 0.8 else 6])
            if i % 4 == 0:
                tip = int(bx + lean * length)
                self.img.stamp(("ab", "ab", "ab", "cc"), tip, by - length - 1,
                               {"a": DIRT[3], "b": DIRT[1], "c": DIRT[0]})

    # --- detalhes ---------------------------------------------------------------

    def flowers(self, clusters):
        """`clusters`: (cx, cy, raio, pétala)."""
        rng = self.rng
        for cx, cy, radius, petal in clusters:
            for _ in range(int(radius / 2.2)):
                x = int(cx + rng.gauss(0, radius / 2.2))
                y = int(cy + rng.gauss(0, radius / 3.4))
                tones = {"a": PETAL[petal], "b": PETAL[petal + 1], "o": PETAL[2 if petal != 2 else 0],
                         "s": GRASS[1], "g": GRASS[3]}
                if rng.random() < 0.55:
                    self.img.stamp((".a.", "aob", ".b.", ".sg", ".s."), x, y, tones)
                else:
                    self.img.stamp(("aa", "bs", ".s"), x, y, tones)

    def litter(self, spots):
        """Folhas caídas sob as copas."""
        rng = self.rng
        tones = (LEAF_WARM[2], LEAF_WARM[3], DIRT[2], DIRT[3], LEAF[3])
        for cx, cy, rx, ry, count in spots:
            for _ in range(count):
                x, y = int(cx + rng.gauss(0, rx / 2)), int(cy + rng.gauss(0, ry / 2))
                tone = rng.choice(tones)
                self.img.stamp(rng.choice((("aa.", ".aa"), (".a", "aa"), ("aaa",))), x, y, {"a": tone})

    def scatter(self, pebbles):
        rng = self.rng
        tones = {"l": STONE[4], "m": STONE[2], "d": GRASS[1]}
        for _ in range(pebbles):
            x, y = rng.randrange(self.w), rng.randrange(self.h)
            if self.img.get(x, y) in GRASS:
                self.pebble(x, y, rng.choice((0, 0, 2, 2, 1)), tones)

    # --- sombras ----------------------------------------------------------------

    def shade(self, mask):
        """Escurece (e esfria) os pixels marcados; cada cor do chão ganha uma única variante de sombra."""
        table = {}
        for key in mask:
            index = self.img.px[key]
            if index not in table:
                r, g, b = PALETTE[index]
                table[index] = color_rgb((int(r * 0.60), int(g * 0.69), int(b * 0.86)))
            self.img.px[key] = table[index]
