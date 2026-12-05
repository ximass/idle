"""Cenarios de combate 512x288 da regiao 2 (Bosque de Eldoria), no estilo de green-fields.png."""
import math
import random
from engine import Canvas, Mat, bayer, fbm, h2, hexc, _pip

W, H = 512, 288


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


class Scene:
    def __init__(self, seed):
        self.cv = Canvas(W, H, seed=seed)
        self.rng = random.Random(seed)
        self.seed = seed

    def ground(self, pal, y0, scale=(38, 26), contrast=1.0, grad=0.0):
        pal = [hexc(c) for c in pal]
        n = len(pal)
        for y in range(y0, H):
            for x in range(W):
                v = fbm(x / scale[0], y / scale[1], self.seed, 3)
                v = (v - 0.5) * contrast + 0.5
                v += (h2(x, y, self.seed) - 0.5) * 0.10
                v -= grad * (1 - (y - y0) / max(1, H - y0))
                idx = int(max(0, min(n - 1, v * n + bayer(x, y) * 0.9)))
                self.cv.dot(x, y, pal[idx], z=-100)

    def fill_rect(self, x0, y0, x1, y1, pal, scale=(30, 20), seed=0, z=-100):
        pal = [hexc(c) for c in pal]
        n = len(pal)
        for y in range(y0, y1):
            for x in range(x0, x1):
                v = fbm(x / scale[0], y / scale[1], seed or self.seed, 3) + (h2(x, y, seed) - 0.5) * 0.1
                idx = int(max(0, min(n - 1, v * n + bayer(x, y) * 0.9)))
                self.cv.dot(x, y, pal[idx], z=z)

    def _raw(self, x, y):
        if 0 <= x < W and 0 <= y < H:
            p = self.cv.px[y][x]
            if p is not None and p[0] == "raw" and self.cv.z[y][x] < -40:
                return p[1]
        return None

    def tint_area(self, cx, cy, rx, ry, color, amount, soft=0.45, angle=0.0, seed=1, z=-99):
        col = hexc(color) if isinstance(color, str) else color
        a = math.radians(angle)
        ca, sa = math.cos(a), math.sin(a)
        for y in range(int(cy - max(rx, ry)) - 1, int(cy + max(rx, ry)) + 2):
            for x in range(int(cx - max(rx, ry)) - 1, int(cx + max(rx, ry)) + 2):
                dx, dy = x + 0.5 - cx, y + 0.5 - cy
                u = (dx * ca + dy * sa) / rx
                v = (-dx * sa + dy * ca) / ry
                d = math.sqrt(u * u + v * v)
                if d >= 1.0:
                    continue
                c = self._raw(x, y)
                if c is None:
                    continue
                k = min(1.0, (1 - d) / soft)
                if k + bayer(x, y) * 0.8 < 0.35:
                    continue
                t = abs(amount) * (0.6 + 0.4 * k)
                self.cv.px[y][x] = ("raw", lerp(c, col, t), -1, 1.0)

    def tint_poly(self, pts, color, amount, seed=3, noise=0.6):
        col = hexc(color) if isinstance(color, str) else color
        minx, maxx = int(min(p[0] for p in pts)), int(max(p[0] for p in pts))
        miny, maxy = int(min(p[1] for p in pts)), int(max(p[1] for p in pts))
        for y in range(max(0, miny), min(H, maxy + 1)):
            for x in range(max(0, minx), min(W, maxx + 1)):
                if not _pip(x + 0.5, y + 0.5, pts):
                    continue
                c = self._raw(x, y)
                if c is None:
                    continue
                n = fbm(x / 9, y / 9, seed, 2)
                if n + bayer(x, y) * 0.6 < 0.45 * noise + 0.1:
                    continue
                self.cv.px[y][x] = ("raw", lerp(c, col, amount), -1, 1.0)

    def band(self, y_center, thick, color, strength, seed=7, wavelength=70, drift=0.0, over_objects=False, x0=0, x1=W):
        """Faixa de nevoa organica: clareia pixels (de objetos tambem, se over_objects) onde o ruido passa do limiar."""
        col = hexc(color)
        for y in range(max(0, int(y_center - thick)), min(H, int(y_center + thick))):
            fall = (1 - abs(y - y_center) / thick) ** 1.6
            for x in range(x0, x1):
                n = fbm(x / wavelength + drift, y / (wavelength * 0.28), seed, 3)
                v = n * fall * strength * 1.6 + (h2(x, y, 99) - 0.5) * 0.12
                if v < 0.42:
                    continue
                p = self.cv.px[y][x]
                if p is None:
                    continue
                amt = min(0.6, 0.28 + v * 0.3)
                if p[0] == "raw":
                    self.cv.px[y][x] = ("raw", lerp(p[1], col, amt), -1, 1.0)
                elif over_objects:
                    mat, inten, part, nz = p
                    idx = int(max(0, min(len(mat.ramp) - 1, round(inten * (len(mat.ramp) - 1)))))
                    self.cv.px[y][x] = ("raw", lerp(mat.ramp[idx], col, amt), -1, 1.0)

    def blades(self, light, dark, count, ymin, ymax, xmin=0, xmax=W, tall=3):
        L, D = hexc(light), hexc(dark)
        for i in range(count):
            x = self.rng.randrange(xmin, xmax)
            y = self.rng.randrange(ymin, ymax)
            if self._raw(x, y) is None:
                continue
            hgt = self.rng.randint(2, tall)
            for k in range(hgt):
                self.cv.dot(x, y - k, L if k >= hgt - 1 else D, z=-85)
            if self.rng.random() < 0.6:
                self.cv.dot(x + 1, y - 1, D, z=-85)
                self.cv.dot(x - 1, y - 1, L, z=-85)

    def flowers(self, petals, center, count, ymin, ymax, xmin=0, xmax=W, stem="#2c5a2b"):
        P = [hexc(c) for c in petals]
        for i in range(count):
            x = self.rng.randrange(xmin, xmax)
            y = self.rng.randrange(ymin, ymax)
            if self._raw(x, y) is None:
                continue
            c = P[self.rng.randrange(len(P))]
            self.cv.dot(x, y + 1, stem, z=-84)
            self.cv.dot(x, y, hexc(center), z=-83)
            for dx, dy in ((-1, 0), (1, 0), (0, -1)):
                self.cv.dot(x + dx, y + dy, c, z=-83)

    def speckle(self, colors, count, ymin, ymax, xmin=0, xmax=W, size=1):
        C = [hexc(c) for c in colors]
        for i in range(count):
            x = self.rng.randrange(xmin, xmax)
            y = self.rng.randrange(ymin, ymax)
            if self._raw(x, y) is None:
                continue
            c = C[self.rng.randrange(len(C))]
            for dx in range(size + (1 if self.rng.random() < 0.4 else 0)):
                self.cv.dot(x + dx, y, c, z=-84)

    def path(self, pts, widths, pal, edge_pal, seed=5):
        P = [hexc(c) for c in pal]
        E = [hexc(c) for c in edge_pal]
        n = len(P)
        samples = []
        for i in range(len(pts) - 1):
            for t in range(24):
                u = t / 24
                samples.append((pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u,
                                widths[i] + (widths[i + 1] - widths[i]) * u))
        minx = int(min(p[0] - p[2] for p in samples)) - 3
        maxx = int(max(p[0] + p[2] for p in samples)) + 3
        miny = int(min(p[1] - p[2] for p in samples)) - 3
        maxy = int(max(p[1] + p[2] for p in samples)) + 3
        for y in range(max(0, miny), min(H, maxy)):
            for x in range(max(0, minx), min(W, maxx)):
                best = 99.0
                for (sx, sy, sw) in samples:
                    d = (math.hypot((x + 0.5 - sx), (y + 0.5 - sy) * 1.7) / sw)
                    if d < best:
                        best = d
                wob = (fbm(x / 7, y / 7, seed, 2) - 0.5) * 0.35
                d = best + wob
                if d >= 1.18:
                    continue
                if self._raw(x, y) is None:
                    continue
                if d > 1.0:
                    self.cv.dot(x, y, E[min(len(E) - 1, int((d - 1.0) / 0.18 * len(E)))], z=-92)
                    continue
                v = fbm(x / 6, y / 5, seed + 1, 3) + (h2(x, y, seed) - 0.5) * 0.15
                idx = int(max(0, min(n - 1, v * n + bayer(x, y) * 0.8)))
                self.cv.dot(x, y, P[idx], z=-92)

    def stone(self, x, y, rx, ry, mat, z=0.0, shadow=0.35):
        self.tint_area(x + rx * 0.5, y + ry * 0.55, rx * 1.15, ry * 0.75, "#000000", shadow)
        self.cv.ell(x, y, rx, ry, mat, z=z, rz=ry * 1.2)

    def tree(self, x, base_y, height, crown_rx, crown_ry, trunk, leaf, leafdk, lean=0.0, trunk_w=5.0, blobs=9,
             shadow=True, z=0.0, branches=0, hi=None, crown_y=None):
        cv = self.cv
        rng = random.Random(int(x * 31 + base_y * 7 + self.seed))
        if shadow:
            self.tint_area(x + crown_rx * 0.35, base_y + 3, crown_rx * 0.95, max(7, crown_ry * 0.45), "#000000", 0.38)
        top = (x + lean, base_y - height)
        cv.ell(x, base_y - 1, trunk_w * 1.9, 3.8, trunk, z=z + 4, rz=3.5)
        cv.cap(x, base_y, top[0], top[1] + height * 0.15, trunk_w, trunk_w * 0.62, trunk, z0=z + 6, z1=z + 6)
        for k in range(branches):
            t = 0.45 + 0.5 * rng.random()
            bx, by = x + lean * t, base_y - height * t
            d = -1 if k % 2 else 1
            cv.cap(bx, by, bx + d * (10 + rng.random() * 9), by - 6 - rng.random() * 8, trunk_w * 0.5, 1.0, trunk, z0=z + 5, z1=z + 5)
        cy = top[1] + (crown_y if crown_y is not None else 0)
        blobs_list = []
        for i in range(blobs):
            a = 2 * math.pi * (i + rng.random() * 0.6) / blobs
            rr = 0.55 + 0.35 * rng.random()
            bx = top[0] + math.cos(a) * crown_rx * rr * 0.7
            by = cy + math.sin(a) * crown_ry * rr * 0.7
            blobs_list.append((bx, by, crown_rx * (0.38 + 0.2 * rng.random()), crown_ry * (0.42 + 0.2 * rng.random())))
        blobs_list.append((top[0], cy, crown_rx * 0.6, crown_ry * 0.62))
        blobs_list.sort(key=lambda b: b[1])
        for (bx, by, rx, ry) in blobs_list:
            cv.ell(bx, by, rx, ry, leafdk, z=z + 14, rz=min(rx, ry))
        for (bx, by, rx, ry) in blobs_list:
            cv.ell(bx - 1.5, by - 2, rx * 0.74, ry * 0.7, leaf, z=z + 22, rz=min(rx, ry) * 0.8)
        if hi:
            for (bx, by, rx, ry) in blobs_list[: max(1, len(blobs_list) // 3)]:
                cv.ell(bx - 3, by - 3.5, rx * 0.36, ry * 0.32, hi, z=z + 30, rz=2.5)
        for i in range(int(blobs * 2.2)):
            a = rng.random() * 2 * math.pi
            rr = 0.82 + 0.22 * rng.random()
            lx = top[0] + math.cos(a) * crown_rx * rr * 0.92
            ly = cy + math.sin(a) * crown_ry * rr * 0.9
            cv.ell(lx, ly, 3.0, 2.4, leaf if i % 2 else leafdk, z=z + 20, rz=2.2)

    def bush(self, x, y, rx, ry, leaf, leafdk, z=0.0, count=7, hi=None, shadow=True):
        cv = self.cv
        rng = random.Random(int(x * 17 + y * 5 + self.seed))
        if shadow:
            self.tint_area(x + rx * 0.3, y + ry * 0.4, rx * 1.1, ry * 0.8, "#000000", 0.35)
        parts = []
        for i in range(count):
            bx = x + (rng.random() - 0.5) * rx * 1.4
            by = y + (rng.random() - 0.5) * ry * 0.9
            parts.append((bx, by, rx * (0.35 + 0.25 * rng.random()), ry * (0.5 + 0.3 * rng.random())))
        parts.sort(key=lambda p: p[1])
        for (bx, by, a, b) in parts:
            cv.ell(bx, by, a, b, leafdk, z=z + 8, rz=min(a, b))
        for (bx, by, a, b) in parts:
            cv.ell(bx - 1, by - 1.5, a * 0.75, b * 0.7, leaf, z=z + 14, rz=min(a, b) * 0.8)
        if hi:
            for (bx, by, a, b) in parts[::2]:
                cv.ell(bx - 2, by - 2.5, a * 0.35, b * 0.3, hi, z=z + 20, rz=2)

    def render(self):
        img = self.cv.render(outline=False)
        pix = img.load()
        for y in range(H):
            for x in range(W):
                if pix[x, y][3] == 0:
                    pix[x, y] = (0, 0, 0, 255)
        return img.convert("RGB")


def mats(leaf_ramp, leafdk_ramp, trunk_ramp, seed=0, leaf_noise=0.2):
    leaf = Mat(leaf_ramp, noise=leaf_noise, scale=1, dith=0.4, seed=seed + 1, gamma=1.1, contour=1)
    leafdk = Mat(leafdk_ramp, noise=leaf_noise, scale=1, dith=0.4, seed=seed + 2, gamma=1.05, contour=1)
    trunk = Mat(trunk_ramp, noise=0.15, sx=1, sy=6, dith=0.3, seed=seed + 3, gamma=1.2, contour=1)
    return leaf, leafdk, trunk


def stone_mat(ramp, seed=0):
    return Mat(ramp, noise=0.12, dith=0.3, seed=seed, gamma=1.1, contour=1)
