"""Base de pixel art indexada, só com a biblioteca padrão (sem Pillow).

Cada pixel é um índice de uma paleta única, sem antialiasing nem filtros. O índice 0 é transparente. O PNG sai
indexado (tipo de cor 3), com `tRNS` apenas quando há transparência, o que garante alfa binário.
"""
import math
import struct
import zlib

PALETTE = [(0, 0, 0)]
_INDEX = {}


def color(hexcode):
    """Índice da cor `#rrggbb` na paleta, registrando-a na primeira vez."""
    rgb = tuple(int(hexcode[i:i + 2], 16) for i in (1, 3, 5))
    return color_rgb(rgb)


def color_rgb(rgb):
    if rgb not in _INDEX:
        if len(PALETTE) >= 256:
            raise ValueError("paleta cheia")
        _INDEX[rgb] = len(PALETTE)
        PALETTE.append(rgb)
    return _INDEX[rgb]


def ramp(spec):
    """Rampa escura -> clara a partir de cores separadas por espaço."""
    return [color(h) for h in spec.split()]


def pick(values, level):
    return values[max(0, min(len(values) - 1, level))]


def hash2(x, y, seed=0):
    n = (x * 374761393 + y * 668265263 + seed * 2246822519) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65536.0


def value_noise(x, y, seed=0):
    x0, y0 = math.floor(x), math.floor(y)
    fx, fy = x - x0, y - y0
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    a, b = hash2(x0, y0, seed), hash2(x0 + 1, y0, seed)
    c, d = hash2(x0, y0 + 1, seed), hash2(x0 + 1, y0 + 1, seed)
    top = a + (b - a) * fx
    return top + (c + (d - c) * fx - top) * fy


class Image:
    def __init__(self, width, height, fill=0):
        self.w, self.h = width, height
        self.px = bytearray([fill]) * (width * height)

    def get(self, x, y):
        if 0 <= x < self.w and 0 <= y < self.h:
            return self.px[y * self.w + x]
        return 0

    def set(self, x, y, index):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.px[y * self.w + x] = index

    def stamp(self, rows, x, y, tones):
        """Carimba um desenho em texto; cada caractere de `tones` vira um índice e `.` é vazio."""
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch != ".":
                    self.set(x + i, y + j, tones[ch])

    def ellipse(self, cx, cy, rx, ry, index):
        for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
            for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
                if ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1:
                    self.set(x, y, index)

    def spans(self, points):
        """Pixels cobertos por um polígono, por linhas."""
        ys = [p[1] for p in points]
        count = len(points)
        for y in range(int(math.floor(min(ys))), int(math.ceil(max(ys))) + 1):
            line = y + 0.5
            cuts = []
            for i in range(count):
                x0, y0 = points[i]
                x1, y1 = points[(i + 1) % count]
                if (y0 <= line < y1) or (y1 <= line < y0):
                    cuts.append(x0 + (line - y0) * (x1 - x0) / (y1 - y0))
            cuts.sort()
            for left, right in zip(cuts[::2], cuts[1::2]):
                for x in range(int(math.ceil(left - 0.5)), int(math.floor(right - 0.5)) + 1):
                    yield x, y

    def poly(self, points, index):
        for x, y in self.spans(points):
            self.set(x, y, index)

    def line(self, x0, y0, x1, y1, index):
        steps = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
        for i in range(steps + 1):
            t = i / steps
            self.set(int(round(x0 + (x1 - x0) * t)), int(round(y0 + (y1 - y0) * t)), index)

    def paste(self, other, x, y):
        for j in range(other.h):
            for i in range(other.w):
                index = other.px[j * other.w + i]
                if index:
                    self.set(x + i, y + j, index)

    def bbox(self):
        xs, ys = [], []
        for y in range(self.h):
            row = self.px[y * self.w:(y + 1) * self.w]
            if any(row):
                ys.append(y)
                xs.append(next(i for i, v in enumerate(row) if v))
                xs.append(self.w - 1 - next(i for i, v in enumerate(reversed(row)) if v))
        return min(xs), min(ys), max(xs) + 1, max(ys) + 1

    def save(self, path, transparent):
        def chunk(tag, data):
            return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

        raw = b"".join(b"\x00" + bytes(self.px[y * self.w:(y + 1) * self.w]) for y in range(self.h))
        png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", self.w, self.h, 8, 3, 0, 0, 0))
        png += chunk(b"PLTE", b"".join(bytes(rgb) for rgb in PALETTE))
        if transparent:
            png += chunk(b"tRNS", b"\x00")
        png += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
        with open(path, "wb") as handle:
            handle.write(png)


def walked(stops, seed, sway=9, bend=10, limit=13, spacing=4):
    """Traçado pisado do circuito fechado que passa por `stops`: uma lista de pontos por trecho.

    A caminhada vai em reta de uma clareira à outra; a trilha desenhada serpenteia em volta dela, em S, e arredonda
    as quinas (até `bend` px para dentro), sem nunca se afastar mais que `limit` px da linha pisada.
    """
    count = len(stops)
    ring, marks, starts = [], [], []
    for i, a in enumerate(stops):
        b = stops[(i + 1) % count]
        steps = max(2, round(math.dist(a, b) / spacing))
        starts.append(len(ring))
        for k in range(steps):
            ring.append((a[0] + (b[0] - a[0]) * k / steps, a[1] + (b[1] - a[1]) * k / steps))
            marks.append((i, k / steps))

    def sigma(vertex):
        here, before, after = stops[vertex], stops[vertex - 1], stops[(vertex + 1) % count]
        turn = math.atan2(after[1] - here[1], after[0] - here[0]) - math.atan2(here[1] - before[1], here[0] - before[0])
        return min(44.0, bend / (0.8 * max(0.05, abs(math.sin(turn / 2)))))

    sigmas = [sigma(i) for i in range(count)]
    total = len(ring)
    out = []
    for j, (leg, t) in enumerate(marks):
        spread = sigmas[leg if t < 0.5 else (leg + 1) % count] / spacing
        window = range(-int(spread * 3), int(spread * 3) + 1)
        weights = [math.exp(-0.5 * (k / spread) ** 2) for k in window]
        x, y = (sum(w * ring[(j + k) % total][axis] for k, w in zip(window, weights)) / sum(weights) for axis in (0, 1))
        a, b = stops[leg], stops[(leg + 1) % count]
        length = math.dist(a, b)
        nx, ny = -(b[1] - a[1]) / length, (b[0] - a[0]) / length
        # Um S por trecho, de lado alternado e força variada, com um tremor de passo; nulo nas clareiras.
        swing = math.sin(2 * math.pi * t) / 0.77 * sway * (0.7 + 0.5 * hash2(leg, 1, seed)) * (-1 if leg % 2 else 1)
        offset = math.sin(math.pi * t) * (swing + (value_noise(t * length / 46, leg * 7, seed) - 0.5) * 6)
        x, y = x + nx * offset, y + ny * offset
        # Preso à linha pisada: o ponto reto correspondente, deslizando só ao longo dela.
        ox, oy = ring[j]
        ux, uy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
        along = max(0.0, min(length, (x - a[0]) * ux + (y - a[1]) * uy))
        px, py = a[0] + ux * along, a[1] + uy * along
        away = math.hypot(x - px, y - py)
        if away > limit:
            x, y = px + (x - px) * limit / away, py + (y - py) * limit / away
        out.append((x, y))
    legs = []
    for i, start in enumerate(starts):
        end = starts[i + 1] if i + 1 < count else total
        legs.append([out[k] for k in range(start, end, 6)] + [out[end % total]])
    return legs


def joined(*legs):
    """Emenda trechos seguidos de `walked`, sem repetir o ponto da junção."""
    points = list(legs[0])
    for leg in legs[1:]:
        points.extend(leg[1:])
    return tuple(points)
