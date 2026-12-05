"""Bestas e insetoides: urso, aranha-gigante, tecela venenosa."""
import math
from engine import Canvas, Mat, crop, tufts, h2


def bear():
    cv = Canvas(84, 66, seed=11)
    fur = Mat(["#1c1311", "#32211b", "#4b3126", "#684631", "#855f42", "#a57f58", "#c9a577"],
              noise=0.13, sx=2.6, sy=1.2, dith=0.30, seed=3, gamma=1.35)
    furdk = Mat(["#150e0e", "#271a17", "#3c2820", "#553828", "#6e4b35", "#8a6444", "#a98160"],
                noise=0.12, sx=2.6, sy=1.2, dith=0.30, seed=5, gamma=1.3)
    muzzle = Mat(["#3a2a22", "#59412f", "#7a5d42", "#9c7b58", "#bf9d73", "#dcc197"], noise=0.08, dith=0.3, seed=9)
    paw = Mat(["#140d0d", "#241815", "#38271f", "#4f372a", "#69493a"], noise=0.08, dith=0.3, seed=2)

    cv.cap(53, 40, 54, 58, 7, 5.5, furdk, z0=-12)
    cv.ell(54, 59, 6.5, 3.2, paw, z=-11)
    cv.cap(31, 41, 29, 58, 6, 5, furdk, z0=-12)
    cv.ell(28, 59, 6.5, 3.2, paw, z=-11)
    cv.ell(45, 32, 25, 17, fur, z=0, rz=17)
    cv.ell(33, 25, 14.5, 14, fur, z=3, rz=14)
    cv.ell(58, 36, 13, 15, fur, z=2, rz=14)
    tufts(cv, fur, 33, 25, 14.5, 14, 200, 280, 6, 2.6, thick=1.8, seed=1, z=3)
    tufts(cv, fur, 47, 32, 25, 17, 262, 325, 6, 2.4, thick=1.8, seed=2, z=1)
    tufts(cv, fur, 58, 36, 13, 15, 285, 345, 4, 2.4, thick=1.8, seed=7, z=2)
    cv.cap(69, 30, 74, 36, 3.2, 2.6, fur, z0=0)
    cv.cap(60, 42, 61, 58, 8.5, 6.2, fur, z0=8)
    cv.ell(61, 59, 8, 3.8, paw, z=9)
    cv.cap(27, 43, 23, 58, 7.5, 6, fur, z0=9)
    cv.ell(22, 59, 8, 3.8, paw, z=10)
    for (x, y) in ((16, 60), (18, 61), (20, 61), (66, 61), (64, 62), (68, 60)):
        cv.dot(x, y, "#e6dec9", z=200)
        cv.dot(x, y + 1, "#a99d88", z=200)
    cv.ell(15, 37, 12, 10.5, fur, z=14, rz=11)
    cv.ell(7, 42, 7.5, 5.2, muzzle, z=22, rz=6)
    cv.ell(15, 27, 3.8, 3.8, fur, z=10)
    cv.ell(24, 28, 3.8, 3.8, fur, z=8)
    cv.dot(15, 27, "#3a2018", 200)
    cv.dot(16, 28, "#3a2018", 200)
    cv.dot(24, 28, "#3a2018", 200)
    for (x, y) in ((1, 40), (2, 40), (1, 41), (2, 41), (3, 40)):
        cv.dot(x, y, "#120c0d", 210)
    cv.dot(2, 40, "#3d3433", 211)
    cv.line(4, 46, 12, 46, "#1b0f0f", 205)
    cv.dot(5, 47, "#efe7d2", 206)
    cv.dot(5, 48, "#d3c8af", 206)
    cv.dot(9, 47, "#efe7d2", 206)
    cv.rect(11, 33, 3, 2, "#1a0e0c", 220)
    cv.dot(11, 33, "#e3a23a", 221)
    cv.dot(12, 33, "#f4cd6d", 221)
    cv.rect(18, 34, 2, 1, "#1a0e0c", 220)
    cv.dot(18, 34, "#c27d28", 221)
    return crop(cv.render())


def _spider(s, body, legs, legsfar, mark, fang, eyes, elite=False):
    cv = Canvas(int(90 * s), int(66 * s), seed=21 if not elite else 31)
    P = lambda x, y: (x * s, y * s)

    def cap(a, b, r0, r1, mat, z):
        (x0, y0), (x1, y1) = P(*a), P(*b)
        cv.cap(x0, y0, x1, y1, r0 * s, r1 * s, mat, z0=z * s)

    def ell(c, rx, ry, mat, z, rz=None):
        x, y = P(*c)
        cv.ell(x, y, rx * s, ry * s, mat, z=z * s, rz=(rz or min(rx, ry)) * s)

    far = [((30, 25), (20, 8), (9, 21)), ((33, 23), (31, 5), (24, 22)),
           ((43, 23), (51, 6), (56, 22)), ((47, 25), (60, 10), (67, 24))]
    for (b, k, t) in far:
        cap(b, k, 3.0, 2.2, legsfar, -16)
        cap(k, t, 2.2, 0.7, legsfar, -16)
    ell((52, 31), 17, 14.5, body, 0, 14)
    ell((28, 31), 11, 9.5, body, 3, 9)
    if elite:
        for i in range(5):
            x, y = 22 + i * 3.4, 22 + abs(i - 2) * 0.9
            cap((x, y + 3), (x - 1.0, y - 2.4), 1.4, 0.4, fang, 16)
    ell((52, 29), 5.5, 7.5, mark, 14.5, 2)
    ell((52, 37), 3.2, 3.4, mark, 14.5, 2)
    near = [((26, 33), (13, 32), (6, 43)), ((30, 37), (20, 40), (15, 50)),
            ((45, 39), (54, 42), (57, 50)), ((50, 36), (62, 38), (70, 46))]
    for (b, k, t) in near:
        cap(b, k, 3.6, 2.6, legs, 10)
        cap(k, t, 2.6, 0.8, legs, 10)
    ell((19, 33), 8, 7, body, 6, 8)
    cap((14, 38), (11, 45), 2.0, 1.1, fang, 14)
    cap((20, 40), (18, 47), 2.0, 1.0, fang, 14)
    pts = [(13, 30), (16, 29), (19, 29), (12, 33), (15, 32)]
    if elite:
        pts += [(17, 26), (21, 27), (13, 27)]
    for (x, y) in pts:
        X, Y = P(x, y)
        X, Y = int(X), int(Y)
        cv.dot(X, Y, eyes[0], 300)
        cv.dot(X, Y - 1, eyes[1] if (x + y) % 2 else eyes[0], 301)
    return cv


def spider():
    body = Mat(["#140f12", "#231a1c", "#38282a", "#54393a", "#74504a", "#98705f"], noise=0.10, dith=0.30, seed=4)
    legs = Mat(["#100c0f", "#1c1517", "#2d2224", "#43302f", "#5d4540"], noise=0.07, dith=0.25, seed=6)
    legsfar = Mat(["#0d0a0d", "#171113", "#241b1c", "#362728", "#4a3633"], noise=0.07, dith=0.25, seed=6)
    mark = Mat(["#5a3a1c", "#8e5a22", "#c28a2f", "#e8bf55"], noise=0.05, dith=0.2, contour=0, seed=8)
    fang = Mat(["#7b7165", "#b6aa97", "#e6dfcd", "#f7f2e4"], noise=0.0, dith=0.0, contour=0)
    cv = _spider(1.0, body, legs, legsfar, mark, fang, ("#3c0707", "#ff4a2f"))
    return crop(cv.render())


def weaver():
    body = Mat(["#0f0a16", "#1b1226", "#2b1d3c", "#432c58", "#5f4079", "#826199"], noise=0.10, dith=0.30, seed=14, gamma=1.1)
    legs = Mat(["#0c0813", "#150e1e", "#241830", "#372648", "#4d3562"], noise=0.07, dith=0.25, seed=16)
    legsfar = Mat(["#09060f", "#110b19", "#1c1327", "#2b1e3a", "#3c2a4e"], noise=0.07, dith=0.25, seed=16)
    mark = Mat(["#7a6aa0", "#a493c8", "#cfc3ee", "#f1ebff"], noise=0.05, dith=0.2, contour=0, seed=18)
    fang = Mat(["#6f6a73", "#b0abb0", "#e4dfe0", "#f7f3f2"], noise=0.0, dith=0.0, contour=0)
    cv = _spider(1.1, body, legs, legsfar, mark, fang, ("#2b0b3a", "#e66bff"), elite=True)
    s = 1.1
    veil, veil2 = "#d9d2f0", "#a79bd0"
    cx, cy = 52 * s, 31 * s
    for a in range(0, 360, 40):
        for r in range(7, 17):
            x = cx + math.cos(math.radians(a)) * r * s * 0.95
            y = cy + math.sin(math.radians(a)) * r * s * 0.82
            if (int(x) + int(y)) % 2 == 0:
                cv.dot(int(x), int(y), veil2, 150)
    for r, c in ((9, veil), (14, veil2)):
        for a in range(0, 360, 6):
            x = cx + math.cos(math.radians(a)) * r * s * 0.95
            y = cy + math.sin(math.radians(a)) * r * s * 0.82
            if (a // 6) % 2 == 0:
                cv.dot(int(x), int(y), c, 150)
    for (a, b) in (((50, 44), (47, 55)), ((57, 45), (62, 55)), ((64, 42), (70, 52))):
        x0, y0, x1, y1 = a[0] * s, a[1] * s, b[0] * s, b[1] * s
        n = int(max(abs(x1 - x0), abs(y1 - y0)))
        for i in range(n + 1):
            t = i / max(1, n)
            x, y = round(x0 + (x1 - x0) * t), round(y0 + (y1 - y0) * t)
            if (x + y) % 2 == 0:
                cv.dot(x, y, veil, 150)
    for (x, y) in ((11, 46), (10, 48), (18, 48), (18, 50)):
        cv.dot(int(x * s), int(y * s), "#8ff04a", 400)
    cv.dot(int(11 * s), int(50 * s), "#d6ff82", 400)
    return crop(cv.render())
