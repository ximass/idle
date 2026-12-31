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
