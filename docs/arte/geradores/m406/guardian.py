"""Guardiao do Carvalho Oco: ente ancestral, tronco oco com olhos de brasa, galhos em garras."""
import math
from engine import Canvas, Mat, crop, h2
from humans import H


def guardian():
    h = H(150, 130, 1.0, seed=91, ox=12)
    bark = Mat(["#120c09", "#221610", "#36251a", "#4e3723", "#6a4c2f", "#8a6a40", "#ab8751"], noise=0.15, sx=1, sy=7, dith=0.30, seed=41, gamma=1.3)
    barkdk = Mat(["#0d0907", "#1b120d", "#2c1e15", "#412d1d", "#59402a", "#735635"], noise=0.15, sx=1, sy=7, dith=0.30, seed=42, gamma=1.2)
    twig = Mat(["#100b08", "#1e140e", "#33231a", "#4b3524", "#654a31", "#85653f"], noise=0.12, sx=1, sy=5, dith=0.28, seed=43, gamma=1.2)
    leaf = Mat(["#07140a", "#0f2713", "#1a3f1e", "#2b5d2c", "#417f3a", "#62a64a", "#8fcc66"], noise=0.17, scale=1, dith=0.38, seed=44, gamma=1.15, contour=2)
    leafdk = Mat(["#06100a", "#0c1f10", "#153218", "#234b25", "#356a31", "#4f8c40"], noise=0.17, scale=1, dith=0.38, seed=45, gamma=1.1, contour=2)
    moss = Mat(["#10210f", "#1d3a19", "#305a25", "#497d33", "#6ea446", "#96c765"], noise=0.20, dith=0.4, seed=46, contour=0)
    void = Mat(["#030201", "#080503", "#110a05", "#1c0f07"], noise=0.05, dith=0.15, contour=0, seed=47)
    ember = Mat(["#5a1405", "#9a2a08", "#d8531a", "#ff8a2a", "#ffc44a", "#fff0a0"], noise=0.04, dith=0.2, contour=0, seed=48)

    h.chain([(92, 88), (104, 100), (116, 108)], [11, 8, 5], barkdk, -20)
    h.chain([(80, 92), (86, 104), (90, 112)], [10, 7, 5], barkdk, -22)
    h.chain([(100, 40), (116, 44), (120, 62)], [9, 7, 5], barkdk, -26)
    for (dx, dy) in ((-6, 12), (0, 15), (6, 12)):
        h.cap((120, 62), (120 + dx, 62 + dy), 3.2, 0.8, twig, -25)
    h.ell((72, 60), 35, 48, bark, 0, 33)
    h.ell((72, 88), 40, 16, bark, 0, 20)
    h.ell((96, 52), 14, 30, bark, 8, 14)
    h.chain([(52, 86), (38, 100), (22, 108)], [14, 10, 6], bark, 20)
    h.chain([(70, 94), (68, 106), (74, 113)], [12, 8, 5], bark, 22)
    h.ell((22, 111), 8, 3.4, barkdk, 20, 3)
    h.ell((74, 116), 8, 3.4, barkdk, 22, 3)
    h.ell((52, 54), 16, 24, void, 26, 6, angle=-6)
    h.ell((50, 70), 10, 6, void, 27, 4)
    h.ell((52, 54), 17.5, 26, barkdk, 22, 6, angle=-6)
    h.ell((52, 54), 14.5, 23, void, 26, 6, angle=-6)
    for (x, y) in ((43, 47), (58, 45)):
        h.ell((x, y), 3.6, 2.6, ember, 60, 2)
        h.dot((x, y), "#fff0a0", 900)
        h.dot((x + 1, y), "#fff0a0", 900)
        h.dot((x, y - 1), "#ffc44a", 900)
    for (x0, y0, x1, y1) in ((42, 66, 43, 73), (47, 68, 47, 77), (54, 68, 55, 77), (60, 66, 59, 73)):
        h.cap((x0, y0), (x1, y1), 1.7, 0.4, twig, 70)
    h.cap((34, 39), (47, 45), 2.6, 2.0, barkdk, 80)
    h.cap((66, 38), (54, 44), 2.6, 2.0, barkdk, 80)
    for (x, y) in ((44, 62), (47, 64), (50, 62), (53, 64), (56, 62), (59, 60)):
        h.dot((x, y), "#b8400f", 600)
        h.dot((x + 1, y), "#ff8a2a", 600)
    h.chain([(46, 34), (26, 30), (10, 44)], [11, 8.5, 6], bark, 40)
    h.ell((9, 46), 6.5, 5, twig, 44, 4)
    for (dx, dy, r) in ((-6, 12, 2.8), (-1, 15, 3.0), (5, 13, 2.8), (9, 8, 2.4)):
        h.chain([(9, 46), (9 + dx * 0.5, 46 + dy * 0.6), (9 + dx, 46 + dy)], [r, r * 0.8, 0.6], twig, 46)
    h.chain([(60, 14), (46, 6), (36, 8)], [9, 6, 3], twig, 6)
    h.chain([(86, 14), (100, 6), (112, 10)], [9, 6, 3], twig, 4)
    clusters = []
    for k in range(15):
        a = math.pi * (1.0 + k / 14.0)
        x = 72 + math.cos(a) * 44 * (0.78 + 0.22 * h2(k, 1, 4))
        y = 12 + math.sin(a) * 16 * (0.8 + 0.3 * h2(k, 2, 4)) + 4
        clusters.append((x, y, 9 + 5 * h2(k, 3, 4), 7 + 4 * h2(k, 4, 4)))
    clusters += [(72, 4, 16, 9), (56, 6, 11, 8), (88, 6, 11, 8)]
    for (x, y, rx, ry) in clusters:
        h.ell((x, y), rx, ry, leafdk, 2, min(rx, ry))
    for (x, y, rx, ry) in clusters:
        h.ell((x - 2, y - 2), rx * 0.74, ry * 0.72, leaf, 12, min(rx, ry) * 0.7)
    for k in range(26):
        a = math.pi * (0.95 + 1.1 * k / 25.0)
        x = 72 + math.cos(a) * (46 + 5 * h2(k, 5, 4))
        y = 14 + math.sin(a) * (21 + 5 * h2(k, 6, 4))
        h.ell((x, y), 3.2, 2.6, leaf if k % 2 else leafdk, 14, 2.4)
    for (x, y, rx, ry, z) in ((50, 24, 11, 4.5, 38), (82, 22, 13, 5, 10), (40, 98, 9, 3.5, 24), (30, 36, 6, 3, 42), (76, 100, 8, 3, 24)):
        h.ell((x, y), rx, ry, moss, z, min(rx, ry))
    return crop(h.cv.render())
