"""Mortos-vivos incorporeos: fogo-fatuo e alma penada."""
import math
from PIL import Image
from engine import Canvas, Mat, crop, bayer, h2
from humans import H

WISP = ["#0f2a66", "#16508f", "#1c7f9e", "#27b39a", "#6ee8b0", "#c8ffe0", "#f4fff4"]


def wisp():
    W, Hh = 44, 48
    cv = Canvas(W, Hh, seed=5)
    samples = []
    lobes = [((15, 36), 9.5, (25, 6), 3.0), ((10, 34), 6.0, (6, 14), -2.4), ((22, 38), 6.5, (36, 20), 2.6),
             ((17, 32), 6.5, (14, 4), -2.0)]
    for (b, rb, tip, bend) in lobes:
        N = 30
        for i in range(N):
            t = i / (N - 1)
            x = b[0] + (tip[0] - b[0]) * t + math.sin(t * math.pi) * bend
            y = b[1] + (tip[1] - b[1]) * t
            r = rb * (1 - t) ** 0.9 + 0.7
            samples.append((x, y, r))
    for y in range(Hh):
        for x in range(W):
            best = 0.0
            for (sx, sy, r) in samples:
                d = math.hypot(x + 0.5 - sx, (y + 0.5 - sy) * 0.95)
                v = 1 - d / r
                if v > best:
                    best = v
            if best <= 0:
                continue
            dens = best + (h2(x, y, 3) - 0.5) * 0.08
            v = dens * 6.4 + bayer(x, y) * 0.9
            if v < 0.0:
                continue
            idx = max(0, min(len(WISP) - 1, int(v)))
            cv.dot(x, y, WISP[idx], z=10)
    for (x, y, c) in ((15, 34, "#f4fff4"), (16, 33, "#f4fff4"), (14, 35, "#c8ffe0"), (16, 35, "#c8ffe0"), (15, 33, "#f4fff4")):
        cv.dot(x, y, c, 30)
    for (x, y, c) in ((32, 9, "#6ee8b0"), (37, 6, "#27b39a"), (29, 16, "#c8ffe0"), (40, 13, "#1c7f9e"),
                      (5, 24, "#6ee8b0"), (2, 31, "#27b39a"), (29, 31, "#27b39a"), (35, 28, "#6ee8b0"), (41, 21, "#27b39a"),
                      (38, 33, "#1c7f9e")):
        cv.dot(x, y, c, 30)
    img = crop(cv.render())
    out = Image.new("RGBA", (img.width, img.height + 6), (0, 0, 0, 0))
    out.paste(img, (0, 0))
    return out


def banshee():
    h = H(66, 80, 1.0, seed=71, ox=8)
    spirit = Mat(["#10163a", "#1f2e63", "#34508f", "#5d80b5", "#92b2d6", "#cde0f1", "#f1f8ff"], noise=0.07, dith=0.30, seed=31,
                 gamma=1.0, outline="#101a44", amb=0.25)
    spiritdk = Mat(["#0d1230", "#18234f", "#283f77", "#46669a", "#7596c0"], noise=0.07, dith=0.30, seed=32,
                   outline="#0d1438", amb=0.25)
    wispy1 = Mat(["#10163a", "#1f2e63", "#34508f", "#5d80b5", "#92b2d6", "#cde0f1"], noise=0.06, dith=0.3, seed=33,
                 alpha=0.78, outline="#142054", amb=0.25)
    wispy2 = Mat(["#10163a", "#1f2e63", "#34508f", "#5d80b5", "#92b2d6"], noise=0.06, dith=0.3, seed=34,
                 alpha=0.52, outline="#142054", amb=0.25)
    hair = Mat(["#0a0d24", "#141a40", "#222d62", "#39508c", "#5a7cb2"], noise=0.10, sx=1, sy=5, dith=0.25, seed=35,
               outline="#0a0d24")
    void = Mat(["#02030a", "#060a1c", "#0c1432"], noise=0.0, dith=0.1, contour=0, seed=36)

    h.chain([(34, 14), (41, 18), (46, 30), (44, 48)], [4.0, 3.4, 2.6, 0.8], hair, -10)
    h.chain([(33, 12), (43, 12), (51, 20), (54, 36)], [3.0, 2.6, 2.0, 0.7], hair, -12)
    h.chain([(35, 18), (44, 26), (48, 40), (50, 56)], [2.6, 2.3, 1.8, 0.7], hair, -8)
    h.chain([(36, 33), (43, 38), (39, 46)], [2.4, 2.0, 1.4], spiritdk, -6)
    h.ell((30, 40), 11, 17, spirit, 2, 11)
    h.poly([(19, 40), (41, 40), (46, 56), (40, 62), (38, 54), (33, 66), (28, 56), (23, 68), (19, 58), (12, 62), (14, 52)],
           wispy1, 0, bevel=3.0)
    h.poly([(14, 56), (22, 58), (26, 70), (20, 66), (17, 72), (12, 64)], wispy2, -2, bevel=2.0)
    h.poly([(32, 58), (42, 54), (46, 66), (40, 62), (37, 72), (33, 66)], wispy2, -2, bevel=2.0)
    for (a, b) in (((24, 34), (20, 52)), ((30, 34), (30, 58)), ((36, 36), (40, 54))):
        h.line(a, b, "#233b78", 80)
    h.chain([(23, 32), (15, 38), (7, 37)], [3.0, 2.4, 1.7], spirit, 12)
    for (dx, dy) in ((-6, -5), (-8, -1), (-6, 4), (-3, 7)):
        h.cap((7, 37), (7 + dx, 37 + dy), 1.1, 0.4, spirit, 13)
    h.ell((29, 20), 7.2, 8.2, spirit, 14, 7)
    h.ell((26, 12), 6.2, 3.4, hair, 22, 3)
    h.chain([(24, 12), (20, 24), (22, 36)], [2.6, 2.0, 1.2], hair, 24)
    h.ell((25, 20), 2.5, 3.2, void, 30, 2)
    h.ell((32, 20), 2.3, 3.0, void, 30, 2)
    h.dot((25, 19), "#9fd0ff", 700)
    h.dot((32, 19), "#9fd0ff", 700)
    h.ell((28, 27), 2.4, 3.4, void, 30, 2)
    h.dot((28, 25), "#e6f2ff", 700)
    h.dot((25, 24), "#cde0f1", 700)
    h.dot((25, 25), "#9fc4ec", 700)
    h.dot((32, 24), "#9fc4ec", 700)
    img = crop(h.cv.render())
    out = Image.new("RGBA", (img.width, img.height + 5), (0, 0, 0, 0))
    out.paste(img, (0, 0))
    return out
