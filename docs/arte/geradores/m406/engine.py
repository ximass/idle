"""Motor de pixel art por elipsoides e capsulas sombreados, sem filtros.

Cada parte escreve pixels com profundidade (z) e intensidade de luz (luz no alto a esquerda, como nos sprites atuais).
A cor final vem de uma rampa pequena de cores por material, com ruido deterministico e pontilhado ordenado (Bayer).
Nada e suavizado ou redimensionado: todo pixel tem uma cor de paleta.
"""
import math
from PIL import Image

BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def bayer(x, y):
    return (BAYER[y & 3][x & 3] + 0.5) / 16 - 0.5


def h2(x, y, s=0):
    n = (x * 374761393 + y * 668265263 + s * 2147483647) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65536.0


def vnoise(x, y, s=0):
    x0, y0 = math.floor(x), math.floor(y)
    fx, fy = x - x0, y - y0
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    a, b = h2(x0, y0, s), h2(x0 + 1, y0, s)
    c, d = h2(x0, y0 + 1, s), h2(x0 + 1, y0 + 1, s)
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(x, y, s=0, octaves=3):
    total, amp, norm = 0.0, 1.0, 0.0
    for o in range(octaves):
        total += vnoise(x * (2 ** o), y * (2 ** o), s + o * 17) * amp
        norm += amp
        amp *= 0.5
    return total / norm


def hexc(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


LIGHT = (-0.45, -0.65, 0.62)
_ln = math.sqrt(sum(c * c for c in LIGHT))
LIGHT = tuple(c / _ln for c in LIGHT)


class Mat:
    """Material: rampa escura->clara, ruido, pontilhado, contorno interno."""

    def __init__(self, ramp, noise=0.10, scale=1, sx=1, sy=1, dith=0.30, amb=0.16, gamma=1.0, seed=0,
                 contour=1, alpha=1.0, outline=None, bias=0.0, shade=1.0):
        self.ramp = [hexc(c) for c in ramp]
        self.noise, self.scale, self.sx, self.sy = noise, scale, sx, sy
        self.dith, self.amb, self.gamma, self.seed = dith, amb, gamma, seed
        self.contour = contour
        self.alpha = alpha
        self.outline = hexc(outline) if outline else None
        self.bias = bias
        self.shade = shade


def darken(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c)


class Canvas:
    def __init__(self, w, h, seed=1):
        self.w, self.h, self.seed = w, h, seed
        self.z = [[-1e9] * w for _ in range(h)]
        self.px = [[None] * w for _ in range(h)]
        self.part = 0

    def _plot(self, x, y, z, n, mat, part):
        if 0 <= x < self.w and 0 <= y < self.h and z > self.z[y][x]:
            nx, ny, nz = n
            d = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]
            diffuse = max(0.0, d)
            inten = mat.amb + (1 - mat.amb) * diffuse
            inten = mat.shade * inten + (1 - mat.shade) * 0.55
            inten = max(0.0, min(1.0, inten + mat.bias)) ** mat.gamma
            self.z[y][x] = z
            self.px[y][x] = (mat, inten, part, nz)

    def dot(self, x, y, color, z=1e6):
        if 0 <= x < self.w and 0 <= y < self.h and z >= self.z[y][x]:
            self.z[y][x] = z
            self.px[y][x] = ("raw", hexc(color) if isinstance(color, str) else color, -1, 1.0)

    def rect(self, x, y, w, h, color, z=1e6):
        for j in range(h):
            for i in range(w):
                self.dot(x + i, y + j, color, z)

    def line(self, x0, y0, x1, y1, color, z=1e6):
        steps = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
        for i in range(steps + 1):
            t = i / max(1, steps)
            self.dot(round(x0 + (x1 - x0) * t), round(y0 + (y1 - y0) * t), color, z)

    def ell(self, cx, cy, rx, ry, mat, z=0.0, rz=None, angle=0.0, zs=1.0):
        self.part += 1
        part = self.part
        rz = rz if rz is not None else min(rx, ry)
        a = math.radians(angle)
        ca, sa = math.cos(a), math.sin(a)
        ext = int(math.ceil(max(rx, ry))) + 2
        for y in range(int(cy) - ext, int(cy) + ext + 1):
            for x in range(int(cx) - ext, int(cx) + ext + 1):
                dx, dy = x + 0.5 - cx, y + 0.5 - cy
                u = (dx * ca + dy * sa) / rx
                v = (-dx * sa + dy * ca) / ry
                d = u * u + v * v
                if d > 1.0:
                    continue
                w = math.sqrt(1 - d)
                lx, ly, lz = u / rx, v / ry, w / rz
                nl = math.sqrt(lx * lx + ly * ly + lz * lz)
                lx, ly, lz = lx / nl, ly / nl, lz / nl
                nx, ny = lx * ca - ly * sa, lx * sa + ly * ca
                self._plot(x, y, z + w * rz * zs, (nx, ny, lz), mat, part)

    def cap(self, x0, y0, x1, y1, r0, r1, mat, z0=0.0, z1=None, zs=1.0):
        self.part += 1
        part = self.part
        z1 = z0 if z1 is None else z1
        ext = int(math.ceil(max(r0, r1))) + 2
        minx, maxx = int(min(x0, x1)) - ext, int(max(x0, x1)) + ext
        miny, maxy = int(min(y0, y1)) - ext, int(max(y0, y1)) + ext
        vx, vy = x1 - x0, y1 - y0
        ll = vx * vx + vy * vy or 1e-9
        for y in range(miny, maxy + 1):
            for x in range(minx, maxx + 1):
                px, py = x + 0.5, y + 0.5
                t = max(0.0, min(1.0, ((px - x0) * vx + (py - y0) * vy) / ll))
                cx, cy = x0 + vx * t, y0 + vy * t
                r = r0 + (r1 - r0) * t
                dx, dy = px - cx, py - cy
                d = (dx * dx + dy * dy) / (r * r)
                if d > 1.0:
                    continue
                w = math.sqrt(1 - d)
                n = math.sqrt(dx * dx / (r * r) + dy * dy / (r * r) + w * w)
                self._plot(x, y, z0 + (z1 - z0) * t + w * r * zs, (dx / r / n, dy / r / n, w / n), mat, part)

    def poly(self, pts, mat, z=0.0, bevel=2.5, tilt=(0.0, 0.0)):
        self.part += 1
        part = self.part
        minx, maxx = int(min(p[0] for p in pts)) - 1, int(max(p[0] for p in pts)) + 1
        miny, maxy = int(min(p[1] for p in pts)) - 1, int(max(p[1] for p in pts)) + 1
        inside = {}
        for y in range(miny, maxy + 1):
            for x in range(minx, maxx + 1):
                if _pip(x + 0.5, y + 0.5, pts):
                    inside[(x, y)] = True
        for (x, y) in inside:
            dmin = bevel
            for r in range(1, int(math.ceil(bevel)) + 1):
                if ((x - r, y) not in inside or (x + r, y) not in inside or (x, y - r) not in inside
                        or (x, y + r) not in inside):
                    dmin = r - 0.5
                    break
            k = min(1.0, dmin / bevel)
            gx = (1 if (x + 1, y) in inside else 0) - (1 if (x - 1, y) in inside else 0)
            gy = (1 if (x, y + 1) in inside else 0) - (1 if (x, y - 1) in inside else 0)
            sx, sy = -gx * (1 - k), -gy * (1 - k)
            nx, ny = sx + tilt[0], sy + tilt[1]
            nz = max(0.15, k)
            nn = math.sqrt(nx * nx + ny * ny + nz * nz)
            self._plot(x, y, z + k, (nx / nn, ny / nn, nz / nn), mat, part)

    def _color(self, x, y):
        cell = self.px[y][x]
        if cell is None:
            return None
        mat, inten, part, nz = cell
        if mat == "raw":
            return ("raw", inten)
        n = len(mat.ramp)
        sxn = (x // mat.scale) if mat.sx == 1 else int(x / mat.sx)
        syn = (y // mat.scale) if mat.sy == 1 else int(y / mat.sy)
        noise = (h2(sxn, syn, mat.seed + self.seed) - 0.5) * 2 * mat.noise
        v = inten * (n - 1) + noise * (n - 1) + bayer(x, y) * mat.dith
        idx = max(0, min(n - 1, int(round(v))))
        return idx, mat

    def render(self, contour_t=1.6, outline_factor=0.55, outline=True):
        w, h = self.w, self.h
        idxs = [[self._color(x, y) for x in range(w)] for y in range(h)]
        out = [[None] * w for _ in range(h)]
        for y in range(h):
            for x in range(w):
                c = idxs[y][x]
                if c is None:
                    continue
                if c[0] == "raw":
                    out[y][x] = (c[1], None)
                    continue
                idx, mat = c
                cell = self.px[y][x]
                part, z = cell[2], self.z[y][x]
                if mat.contour:
                    for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        qx, qy = x + dx, y + dy
                        if 0 <= qx < w and 0 <= qy < h and self.px[qy][qx] is not None:
                            q = self.px[qy][qx]
                            if q[0] != "raw" and q[2] != part and self.z[qy][qx] < z - contour_t:
                                idx = min(idx, mat.contour)
                                break
                    for dx, dy in ((-1, 0), (0, -1)):
                        qx, qy = x + dx, y + dy
                        if 0 <= qx < w and 0 <= qy < h and self.px[qy][qx] is not None:
                            q = self.px[qy][qx]
                            if q[0] != "raw" and q[2] != part and self.z[qy][qx] > z + contour_t * 1.5:
                                idx = max(0, idx - 1)
                                break
                if mat.alpha < 1.0 and (bayer(x, y) + 0.5) >= mat.alpha:
                    continue
                out[y][x] = (mat.ramp[idx], mat)
        img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        pix = img.load()
        for y in range(h):
            for x in range(w):
                c = out[y][x]
                if c is not None:
                    col = c[0]
                    pix[x, y] = (col[0], col[1], col[2], 255)
        if outline:
            for y in range(h):
                for x in range(w):
                    if out[y][x] is not None:
                        continue
                    best = None
                    for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        qx, qy = x + dx, y + dy
                        if 0 <= qx < w and 0 <= qy < h and out[qy][qx] is not None:
                            cq = out[qy][qx]
                            if isinstance(cq[1], Mat):
                                m = cq[1]
                                col = m.outline or darken(m.ramp[0], outline_factor)
                            else:
                                col = darken(cq[0], 0.4)
                            if best is None or sum(col) < sum(best):
                                best = col
                    if best is not None:
                        pix[x, y] = (best[0], best[1], best[2], 255)
        return img


def _pip(x, y, pts):
    inside = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, yi = pts[i]
        xj, yj = pts[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def crop(img, pad=0):
    box = img.getbbox()
    c = img.crop(box)
    if pad:
        out = Image.new("RGBA", (c.width + 2 * pad, c.height + 2 * pad), (0, 0, 0, 0))
        out.paste(c, (pad, pad))
        return out
    return c


def tufts(cv, mat, cx, cy, rx, ry, a0, a1, n, length, thick=1.4, seed=0, z=0.0, angle=0.0):
    for i in range(n):
        t = (i + h2(i, 3, seed) * 0.8) / max(1, n)
        a = math.radians(a0 + (a1 - a0) * t)
        ex, ey = cx + math.cos(a) * rx * 0.93, cy + math.sin(a) * ry * 0.93
        ln = length * (0.6 + 0.8 * h2(i, 9, seed))
        ox = math.cos(a) + (h2(i, 5, seed) - 0.5) * 0.7
        oy = math.sin(a) + (h2(i, 7, seed) - 0.5) * 0.7
        norm = math.hypot(ox, oy) or 1
        cv.cap(ex, ey, ex + ox / norm * ln, ey + oy / norm * ln, thick, 0.45, mat, z0=z, z1=z)
