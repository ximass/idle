"""Humanoides olhando para a esquerda: salteador, capitao salteador, esqueleto guardiao."""
import math
from engine import Canvas, Mat, crop, h2


class H:
    def __init__(self, w, h, s=1.0, seed=1, ox=10):
        self.cv, self.s, self.ox = Canvas(int(w * s), int(h * s), seed), s, ox

    def P(self, x, y):
        return ((x + self.ox) * self.s, y * self.s)

    def cap(self, a, b, r0, r1, mat, z=0.0):
        (x0, y0), (x1, y1) = self.P(*a), self.P(*b)
        self.cv.cap(x0, y0, x1, y1, r0 * self.s, r1 * self.s, mat, z0=z * self.s)

    def chain(self, pts, radii, mat, z=0.0):
        for i in range(len(pts) - 1):
            self.cap(pts[i], pts[i + 1], radii[i], radii[i + 1], mat, z)

    def ell(self, c, rx, ry, mat, z=0.0, rz=None, angle=0.0):
        x, y = self.P(*c)
        self.cv.ell(x, y, rx * self.s, ry * self.s, mat, z=z * self.s, rz=(rz or min(rx, ry)) * self.s, angle=angle)

    def poly(self, pts, mat, z=0.0, bevel=2.0, tilt=(0, 0)):
        self.cv.poly([self.P(*p) for p in pts], mat, z=z * self.s, bevel=bevel * self.s, tilt=tilt)

    def dot(self, p, color, z=500):
        x, y = self.P(*p)
        self.cv.dot(int(x), int(y), color, z)

    def line(self, a, b, color, z=500):
        (x0, y0), (x1, y1) = self.P(*a), self.P(*b)
        self.cv.line(int(x0), int(y0), int(x1), int(y1), color, z)


SKIN = ["#2a1a17", "#4f332a", "#7a523d", "#a47856", "#c79c76"]
STEEL = ["#1c2128", "#3a424d", "#68727f", "#a1abb5", "#d9e0e5"]


def bandit():
    h = H(76, 80, 0.88, seed=41)
    cloak = Mat(["#09130e", "#12211a", "#1c3326", "#2a4a33", "#3d6544", "#55845a"], noise=0.09, dith=0.28, seed=1, gamma=1.15)
    cloakdk = Mat(["#070e0b", "#0d1812", "#15261c", "#1f372a", "#2d4d38"], noise=0.08, dith=0.25, seed=2, gamma=1.1)
    leather = Mat(["#140e0b", "#261a13", "#3d2a1d", "#573d29", "#76563a", "#97724c"], noise=0.10, dith=0.28, seed=3, gamma=1.15)
    pants = Mat(["#0f0e0e", "#1c1a1a", "#2d2a28", "#423d38", "#5a534b"], noise=0.09, dith=0.25, seed=4)
    boot = Mat(["#0b0807", "#16100d", "#271b14", "#3b2a1e", "#52392a"], noise=0.07, dith=0.25, seed=5)
    skin = Mat(SKIN, noise=0.05, dith=0.2, seed=6)
    steel = Mat(STEEL, noise=0.04, dith=0.1, seed=7, contour=1)
    void = Mat(["#050705", "#0a0d0a", "#121612"], noise=0.0, dith=0.1, contour=0, seed=8)

    h.chain([(44, 50), (46, 60), (48, 71)], [4.4, 3.7, 3.0], pants, -8)
    h.ell((51, 72), 6, 2.8, boot, -7, 4)
    h.chain([(36, 50), (31, 60), (24, 71)], [4.9, 4.0, 3.2], pants, 8)
    h.ell((22, 72), 6.5, 3, boot, 9, 4)
    h.poly([(40, 30), (52, 33), (60, 54), (56, 68), (46, 63), (42, 48)], cloakdk, -6, bevel=2.5)
    h.chain([(46, 34), (51, 42), (47, 49)], [3.3, 3, 2.6], cloakdk, -4)
    h.ell((46, 50), 2.6, 2.6, skin, -3)
    h.ell((39, 41), 10.5, 14, leather, 2, 10)
    h.cap((29, 51), (49, 52), 2, 2, boot, 8)
    h.dot((33, 51), "#d6a63a")
    h.dot((34, 51), "#f1d070")
    h.ell((39, 31), 13, 7.5, cloak, 10, 8)
    h.ell((34, 24), 10.2, 11, cloak, 14, 11)
    h.poly([(40, 17), (52, 22), (46, 31), (38, 28)], cloak, 6, bevel=2.2)
    h.ell((27, 27), 5.4, 6.2, void, 24, 4)
    for (x, y) in ((24, 26), (29, 26)):
        h.dot((x, y), "#f4e9a1", 600)
        h.dot((x, y + 1), "#9eb86a", 600)
    h.chain([(31, 33), (23, 40), (16, 41)], [3.8, 3.4, 3.0], cloak, 14)
    h.ell((14, 41), 3.1, 3.1, leather, 15)
    h.poly([(14, 40), (5, 33), (3, 34), (12, 44)], steel, 16, bevel=1.4)
    h.line((13, 40), (4, 33), "#eef3f5", 620)
    h.cap((11, 38), (9, 47), 1.2, 1.2, boot, 17)
    return crop(h.cv.render())


def captain():
    s = 0.9
    h = H(76, 80, s, seed=51)
    leather = Mat(["#170f0b", "#2c1c13", "#46301d", "#654526", "#8a6234", "#b08846"], noise=0.10, dith=0.28, seed=11, gamma=1.2)
    cape = Mat(["#1c0809", "#331011", "#511a19", "#72271f", "#963a2b", "#b9553a"], noise=0.09, dith=0.28, seed=12, gamma=1.15)
    capedk = Mat(["#140607", "#250d0e", "#3a1413", "#521d1a", "#6e2a22"], noise=0.08, dith=0.25, seed=13)
    pants = Mat(["#0f0d0c", "#1d1917", "#2f2925", "#463d35", "#625548"], noise=0.09, dith=0.25, seed=14)
    boot = Mat(["#0a0706", "#150f0c", "#261a13", "#3a291d", "#523b2a"], noise=0.07, dith=0.25, seed=15)
    skin = Mat(SKIN, noise=0.05, dith=0.2, seed=16)
    steel = Mat(STEEL, noise=0.04, dith=0.1, seed=17)
    gold = Mat(["#4a3410", "#7b5a1b", "#b88a2c", "#e3be55", "#fbe69a"], noise=0.03, dith=0.1, seed=18)
    hat = Mat(["#0e0b0d", "#1a1518", "#2b2227", "#40333a", "#574650"], noise=0.07, dith=0.25, seed=19)
    beard = Mat(["#0c0908", "#1a1311", "#2c211c", "#443630"], noise=0.10, dith=0.3, seed=20)

    h.chain([(44, 50), (47, 60), (50, 71)], [4.6, 3.9, 3.1], pants, -8)
    h.ell((53, 72), 6.2, 2.9, boot, -7, 4)
    h.chain([(36, 50), (30, 60), (23, 71)], [5.1, 4.2, 3.4], pants, 8)
    h.ell((21, 72), 7, 3.2, boot, 9, 4)
    h.poly([(30, 63), (37, 62), (35, 69), (26, 70)], boot, 10, bevel=1.5)
    h.poly([(41, 30), (54, 32), (63, 56), (58, 70), (47, 64), (42, 46)], capedk, -6, bevel=2.5)
    h.line((58, 69), (47, 64), "#d9b04a", 100)
    h.chain([(46, 34), (52, 41), (45, 48)], [3.4, 3.1, 2.7], leather, -4)
    h.ell((44, 48), 2.6, 2.6, skin, -3)
    h.ell((39, 41), 11, 14.5, leather, 2, 10)
    for (x, y) in ((33, 36), (39, 34), (45, 36), (35, 44), (43, 44)):
        h.dot((x, y), "#e3be55", 400)
    h.cap((28, 52), (50, 53), 2.2, 2.2, boot, 8)
    h.ell((33, 52), 2.4, 2.2, gold, 12)
    h.ell((33, 33), 7.2, 5.2, steel, 16, 5)
    h.ell((47, 31), 5.5, 4.6, steel, 8, 4)
    h.ell((35, 22), 7.4, 7.8, skin, 14, 6)
    h.ell((31, 28), 4.0, 3.2, beard, 22, 3)
    h.dot((30, 21), "#10090a", 600)
    h.dot((34, 21), "#10090a", 600)
    h.dot((30, 22), "#e8e0cf", 590)
    h.dot((28, 24), "#7a4a3a", 600)
    h.ell((36, 16), 11, 3.4, hat, 30, 3)
    h.ell((37, 12), 6.2, 5.2, hat, 34, 5)
    h.line((27, 16), (46, 16), "#d9b04a", 700)
    h.cap((42, 11), (52, 8), 1.5, 0.4, cape, 36)
    h.cap((42, 11), (51, 13), 1.1, 0.4, cape, 36)
    h.chain([(28, 33), (19, 38), (12, 38)], [4.2, 3.6, 3.1], leather, 18)
    h.ell((10, 38), 3.2, 3.2, skin, 19)
    h.poly([(10, 37), (3, 29), (-2, 22), (-1, 20), (5, 26), (13, 35)], steel, 20, bevel=1.2)
    h.line((9, 36), (-1, 21), "#f1f5f7", 650)
    h.cap((7, 40), (13, 33), 1.3, 1.3, gold, 22)
    return crop(h.cv.render())


def warden():
    s = 0.88
    h = H(80, 84, s, seed=61)
    bone = Mat(["#1c1816", "#3a3330", "#675d52", "#9a8d78", "#c9bda4", "#ebe2c9"], noise=0.07, dith=0.26, seed=21, gamma=1.1)
    bonedk = Mat(["#141110", "#292322", "#483f38", "#6d6254", "#8f826c"], noise=0.07, dith=0.25, seed=22)
    rust = Mat(["#1d0f0a", "#3b1d11", "#5e2f18", "#85431f", "#b0602c", "#d68844"], noise=0.14, scale=1, dith=0.3, seed=23, gamma=1.15)
    rustdk = Mat(["#170b08", "#2c150d", "#452312", "#62331a", "#82461f"], noise=0.12, dith=0.28, seed=24)
    cloth = Mat(["#07100f", "#0d1d1c", "#14302e", "#1d4643", "#2b625c"], noise=0.10, dith=0.28, seed=25)
    blade = Mat(["#1a1916", "#38342c", "#5f594b", "#8a8370", "#b6ae96"], noise=0.09, dith=0.2, seed=26)
    void = Mat(["#030404", "#080a0a", "#101414"], noise=0.0, dith=0.1, contour=0, seed=27)

    h.chain([(44, 52), (46, 62), (48, 72)], [3.6, 3.2, 2.8], bonedk, -8)
    h.ell((51, 73), 6, 2.6, bonedk, -7, 3)
    h.poly([(42, 60), (49, 60), (49, 69), (43, 69)], rustdk, -6, bevel=1.4)
    h.chain([(36, 52), (31, 62), (24, 72)], [4.2, 3.8, 3.2], bone, 8)
    h.poly([(26, 60), (34, 59), (32, 70), (24, 70)], rust, 9, bevel=1.6)
    h.ell((22, 73), 6.4, 2.8, bone, 9, 3)
    h.poly([(30, 52), (48, 52), (50, 66), (46, 62), (42, 68), (37, 62), (33, 67), (29, 60)], cloth, 4, bevel=1.4)
    h.ell((40, 40), 8.5, 13, void, 0, 8)
    h.cap((41, 28), (41, 52), 1.6, 1.8, bonedk, 3)
    for i, y in enumerate(range(31, 49, 4)):
        w = 8 - abs(i - 1.5) * 1.1
        h.cap((40 - w, y + 1), (40 + w * 0.5, y), 1.7, 1.5, bone, 12)
    h.poly([(30, 29), (46, 28), (47, 40), (40, 46), (32, 42)], rust, 16, bevel=2.2)
    h.line((32, 34), (44, 33), "#2a140d", 500)
    h.ell((31, 32), 7.0, 5.2, rust, 24, 5)
    h.ell((48, 30), 5.4, 4.6, rustdk, 8, 4)
    h.chain([(46, 32), (52, 40), (48, 47)], [2.2, 2.0, 1.8], bonedk, -4)
    h.ell((34, 17), 7.4, 7.6, bone, 18, 7)
    h.ell((32, 24), 5.2, 3.6, bone, 17, 3)
    h.line((28, 25), (36, 25), "#1a1412", 600)
    for x in (29, 31, 33, 35):
        h.dot((x, 24), "#efe6cf", 610)
    h.ell((30, 17), 2.7, 3.0, void, 30, 2)
    h.ell((36, 17), 2.5, 2.8, void, 30, 2)
    h.dot((30, 17), "#ffb347", 700)
    h.dot((36, 17), "#ffb347", 700)
    h.dot((30, 16), "#ffe08a", 710)
    h.dot((33, 21), "#2a211c", 650)
    h.ell((34, 11), 6.5, 3.0, bone, 28, 3)
    h.poly([(14, 26), (20, 26), (22, 70), (17, 76), (12, 70)], blade, 26, bevel=2.4)
    for (x, y) in ((16, 36), (18, 44), (15, 52), (18, 60), (16, 68)):
        h.dot((x, y), "#b0602c", 600)
        h.dot((x + 1, y), "#85431f", 600)
    h.line((17, 28), (18, 68), "#d8d0b6", 610)
    h.cap((10, 31), (24, 31), 1.8, 1.8, rustdk, 28)
    h.cap((17, 20), (17, 31), 1.6, 1.6, rustdk, 28)
    h.ell((17, 17), 2.4, 2.4, rust, 28)
    h.chain([(30, 33), (23, 39), (19, 33)], [2.8, 2.5, 2.4], bone, 22)
    h.ell((18, 32), 2.9, 2.9, bone, 30)
    return crop(h.cv.render())
