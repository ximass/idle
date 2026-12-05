"""Composicao dos quatro cenarios."""
import math
import random
from engine import Mat
from scenery import Scene, W, H, mats, stone_mat

GREEN_LEAF = ["#0c2010", "#173a1b", "#26562a", "#3b7a38", "#58a047", "#82c860", "#b3e883"]
GREEN_LEAFDK = ["#08150b", "#102a14", "#1a421f", "#295e2b", "#3d7f39", "#589f48"]
BARK = ["#120c09", "#231811", "#38271b", "#523a26", "#6e5133", "#8d6c43"]
ROCK = ["#1d1f22", "#363a3d", "#555a5c", "#7c8281", "#a6aba5", "#cdd0c4"]


def orla():
    s = Scene(101)
    leaf, leafdk, trunk = mats(GREEN_LEAF, GREEN_LEAFDK, BARK, seed=10)
    far_leaf, far_dk, far_trunk = mats(["#0a1c12", "#12301d", "#1c472b", "#2a6038", "#3f7e48"],
                                       ["#07140d", "#0d2316", "#153823", "#214e2e", "#306a3a"], ["#0e0e10", "#1a1a1d", "#2a2a2c", "#3d3b38"], seed=20, leaf_noise=0.18)
    rock = stone_mat(ROCK, 5)
    s.fill_rect(0, 0, W, 120, ["#091a10", "#0f2a19", "#173d24", "#21522d"], scale=(28, 18), seed=3)
    s.ground(["#2d5a24", "#38702b", "#448434", "#549a3c", "#68b047", "#7fc352"], 72, scale=(46, 30), contrast=1.15, grad=0.28)
    s.tint_area(300, 140, 150, 55, "#f6e9a0", 0.30, soft=0.7)
    s.tint_area(120, 205, 90, 28, "#000000", 0.22, soft=0.7)
    s.tint_area(430, 240, 100, 30, "#000000", 0.2, soft=0.7)
    s.path([(236, 292), (258, 244), (300, 196), (330, 160), (342, 128), (350, 100)],
           [64, 50, 40, 26, 17, 11], ["#6b4c2d", "#7e5c36", "#926c40", "#a78049", "#bd9658"], ["#4f5a2a", "#445b2b"], seed=9)
    s.stone(278, 214, 3.4, 2.0, rock, z=-50)
    s.stone(240, 262, 4, 2.4, rock, z=-50)
    s.stone(318, 172, 3, 1.8, rock, z=-50)
    s.blades("#8fd061", "#2c5f27", 520, 100, H, tall=4)
    s.blades("#a7e276", "#3b7a33", 160, 100, H, tall=3)
    s.flowers(["#e9f4ff", "#bfe0ff", "#fff7d8"], "#f2c94a", 70, 112, H)
    s.speckle(["#d9e86a", "#b7d65a"], 140, 100, H)
    rng = random.Random(7)
    for i in range(24):
        x = 4 + i * 22 + rng.randint(-6, 6)
        y = 70 + rng.randint(-10, 8)
        s.tree(x, y + 16, 38 + rng.randint(-4, 6), 26, 20, far_trunk, far_leaf, far_dk, lean=rng.randint(-2, 2), trunk_w=3, blobs=6, shadow=False, z=-30 + y * 0.1)
    hi = Mat(["#9fd96e", "#c8f08d", "#e6ffb3"], noise=0.15, dith=0.4, contour=0, seed=3)
    for (x, y, hgt, cr) in ((46, 118, 66, 32), (132, 100, 58, 28), (206, 92, 52, 25), (402, 102, 56, 27), (470, 120, 66, 31)):
        s.tree(x, y, hgt, cr, cr * 0.82, trunk, leaf, leafdk, lean=(-2 if x < 256 else 3), trunk_w=3.6, blobs=8, z=y * 1.6, branches=2, hi=hi, crown_y=-10)
    s.tree(14, 306, 70, 62, 40, trunk, leaf, leafdk, lean=10, trunk_w=8, blobs=9, z=380, shadow=False, branches=1, crown_y=8)
    s.tree(500, 312, 72, 66, 42, trunk, leaf, leafdk, lean=-10, trunk_w=8, blobs=9, z=400, shadow=False, branches=1, crown_y=8)
    s.bush(120, 272, 26, 12, leaf, leafdk, z=300, count=7)
    s.bush(412, 280, 24, 11, leaf, leafdk, z=300, count=6)
    s.bush(176, 134, 14, 8, leaf, leafdk, z=100, count=5)
    s.stone(390, 138, 6, 4, rock, z=60)
    s.stone(396, 134, 4, 3, rock, z=62)
    return s.render()


def matagal():
    s = Scene(202)
    leaf, leafdk, trunk = mats(["#0a170c", "#13280f", "#1f3c16", "#315a20", "#4b7b2b", "#6f9d3a", "#9bc552"],
                               ["#070f08", "#0d1a0b", "#162b10", "#23441a", "#356228", "#4d8434"],
                               ["#0d0a08", "#1a130e", "#2b2016", "#413020", "#5a432b", "#78593a"], seed=30, leaf_noise=0.22)
    dry_leaf, dry_dk, _ = mats(["#2a1c0a", "#4a2f10", "#6e4716", "#946220", "#bb8530", "#dcab45"],
                               ["#1c1208", "#33200c", "#4d3210", "#6b4616", "#8d6220"], BARK, seed=40, leaf_noise=0.22)
    rock = stone_mat(["#15171a", "#2b2e32", "#44494c", "#646a69", "#8a8f87"], 8)
    wood = Mat(["#140d08", "#26180e", "#3d2915", "#573b1f", "#775229", "#9a7036"], noise=0.12, sx=1, sy=5, dith=0.3, seed=9, gamma=1.15)
    ground_pal = ["#14240f", "#1c3313", "#274519", "#35591f", "#46702a", "#5d8734"]
    s.fill_rect(0, 0, W, 130, ["#06100a", "#0b1b0e", "#12281a", "#1b3a24"], scale=(22, 14), seed=5)
    s.ground(ground_pal, 80, scale=(34, 22), contrast=1.3, grad=0.30)
    s.tint_area(150, 190, 120, 40, "#6b4a16", 0.28, soft=0.8)
    s.tint_area(380, 230, 110, 32, "#6b4a16", 0.25, soft=0.8)
    s.tint_area(280, 140, 90, 28, "#6b4a16", 0.22, soft=0.8)
    s.path([(-10, 232), (70, 218), (150, 196), (230, 170), (310, 150), (390, 126), (470, 112), (530, 108)],
           [22, 24, 22, 20, 18, 15, 12, 12], ["#4a361f", "#5c4426", "#725430", "#876338"], ["#2e3d1a", "#24351a"], seed=15)
    s.blades("#6f9d3a", "#1f3c16", 420, 100, H, tall=4)
    s.blades("#9bc552", "#2c4d1b", 90, 120, H, tall=3)
    s.speckle(["#8a5a1c", "#b07a28", "#d9a34a", "#6b4414"], 380, 90, H)
    s.flowers(["#d9c4ff", "#b0a0e8"], "#f3e58a", 18, 120, H)
    for (x0, x1) in ((60, 150), (230, 320), (380, 470)):
        s.tint_poly([(x0 + 40, 70), (x0 + 74, 70), (x1 - 40, 270), (x0 - 40, 270)], "#f6e38a", 0.2, noise=1.1)
    for k in range(9):
        a = 2 * math.pi * k / 9
        s.stone(112 + math.cos(a) * 15, 118 + math.sin(a) * 6, 4.0, 3.0, rock, z=20)
    s.tint_area(112, 118, 11, 4.5, "#000000", 0.7, soft=0.5)
    s.cv.ell(112, 118, 7, 3, Mat(["#0a0807", "#1a1210", "#2a1d17"], noise=0.1, dith=0.2, seed=2, contour=0), z=10, rz=1)
    rng = random.Random(8)
    for i in range(34):
        x = -8 + i * 16 + rng.randint(-5, 5)
        y = 78 + rng.randint(-18, 14)
        s.bush(x, y, 22, 17, leaf, leafdk, z=y * 0.5, count=6, shadow=False)
    for i in range(8):
        x = 30 + i * 66 + rng.randint(-14, 14)
        s.tree(x, 88 + rng.randint(-6, 10), 70, 32, 26, trunk, leaf, leafdk, lean=rng.randint(-6, 6), trunk_w=4.6, blobs=8, z=40, shadow=False, branches=3, crown_y=-6)
    s.bush(60, 262, 50, 26, leaf, leafdk, z=300, count=10)
    s.bush(476, 262, 56, 28, leaf, leafdk, z=300, count=10)
    s.bush(270, 292, 90, 20, leafdk, leafdk, z=290, count=10)
    s.bush(30, 160, 24, 22, leaf, leafdk, z=150, count=6)
    s.bush(500, 170, 20, 22, leaf, leafdk, z=150, count=6)
    s.tint_area(176, 140, 18, 6, "#000000", 0.4)
    s.cv.ell(172, 134, 11, 8, wood, z=70, rz=7)
    s.cv.line(162, 133, 182, 133, "#2a190c", z=900)
    s.cv.line(172, 126, 172, 140, "#2a190c", z=900)
    s.cv.ell(194, 128, 6, 7, wood, z=70, rz=6)
    s.cv.line(188, 126, 200, 126, "#6a707a", z=900)
    s.cv.line(188, 131, 200, 131, "#6a707a", z=900)
    s.band(96, 44, "#c4d6a0", 0.25, seed=4, wavelength=70, over_objects=True)
    return s.render()


def vale():
    s = Scene(303)
    leaf, leafdk, trunk = mats(["#0c1218", "#141d26", "#1f2c36", "#2f4150", "#44596a"],
                               ["#080c11", "#0e141b", "#161f28", "#212e3a"],
                               ["#0b0b0f", "#17161d", "#25242c", "#39363f", "#524e57", "#706b72"], seed=50, leaf_noise=0.10)
    stone = Mat(["#0f1318", "#1f262e", "#323c46", "#4b5865", "#6a7a89", "#93a3b0"], noise=0.13, dith=0.3, seed=21, gamma=1.1)
    stonedk = Mat(["#0c0f13", "#171c22", "#262e36", "#39444e", "#515f6c"], noise=0.13, dith=0.3, seed=22, gamma=1.1)
    moss = Mat(["#0f2018", "#1a3a2a", "#2b5a3e", "#43805a"], noise=0.2, dith=0.4, seed=23, contour=0)
    s.fill_rect(0, 0, W, 130, ["#0a1017", "#101a24", "#182735", "#223647", "#2e4659"], scale=(60, 20), seed=6)
    s.ground(["#18222a", "#1f2d35", "#283a42", "#34484f", "#45595c", "#586a68"], 90, scale=(42, 26), contrast=1.2, grad=0.25)
    s.tint_area(380, 70, 150, 50, "#aecdea", 0.20, soft=0.9)
    s.tint_area(130, 220, 120, 30, "#000000", 0.2, soft=0.8)
    s.path([(560, 150), (470, 160), (390, 180), (310, 205), (230, 225), (150, 245), (60, 268), (-20, 292)],
           [16, 16, 18, 19, 20, 21, 22, 22], ["#2e3a43", "#37444e", "#425059", "#4f5e68", "#5d6d77"], ["#26343a", "#212e33"], seed=19)
    s.blades("#6f8f86", "#2a3d3d", 260, 110, H, tall=3)
    s.blades("#9dbbb2", "#34504f", 60, 110, H, tall=2)
    s.speckle(["#aab9bd", "#7f9096", "#5e6e74"], 320, 100, H)
    s.flowers(["#cfe0ff", "#9cb7e8"], "#e8e8b0", 22, 120, H, stem="#26423a")
    rng = random.Random(11)

    def grave(x, y, w, hh, kind, z):
        s.tint_area(x + w * 0.5, y + 1, w * 1.1, 3.2, "#000000", 0.4)
        if kind == 0:
            s.cv.ell(x, y - hh * 0.5, w * 0.5, hh * 0.55, stone, z=z, rz=5)
            s.cv.cap(x - w * 0.42, y - hh * 0.5, x - w * 0.42, y - 1, w * 0.4, w * 0.4, stone, z0=z + 1)
            s.cv.cap(x + w * 0.42, y - hh * 0.5, x + w * 0.42, y - 1, w * 0.4, w * 0.4, stonedk, z0=z)
            s.cv.cap(x, y - hh * 0.4, x, y - 1, w * 0.45, w * 0.45, stone, z0=z + 2)
        else:
            s.cv.cap(x, y, x, y - hh, w * 0.28, w * 0.28, stone, z0=z)
            s.cv.cap(x - w * 0.5, y - hh * 0.68, x + w * 0.5, y - hh * 0.68, w * 0.24, w * 0.24, stone, z0=z + 1)
        s.cv.ell(x - w * 0.2, y - 1, w * 0.3, 2, moss, z=z + 8, rz=1)
    for i in range(11):
        x = 24 + i * 46 + rng.randint(-10, 10)
        y = 104 + rng.randint(-6, 12)
        grave(x, y, 14 + rng.randint(0, 5), 20 + rng.randint(0, 6), i % 2, 20 + y)
    for (x, y) in ((70, 168), (440, 150), (480, 230), (36, 236)):
        grave(x, y, 17, 22, 0, 60 + y)
    void = Mat(["#04070a", "#070b10", "#0c1219"], noise=0.0, dith=0.1, contour=0, seed=2)
    for (x0, x1) in ((50, 66), (118, 134)):
        s.tint_area((x0 + x1) / 2 + 6, 112, 14, 4, "#000000", 0.45)
        s.cv.cap((x0 + x1) / 2, 112, (x0 + x1) / 2, 50, 9, 8, stone, z0=70)
    s.cv.ell(92, 52, 46, 22, stonedk, z=72, rz=7)
    s.cv.ell(92, 70, 28, 22, void, z=90, rz=2)
    s.cv.ell(92, 50, 46, 20, stone, z=85, rz=6)
    s.cv.ell(92, 62, 28, 22, void, z=100, rz=2)

    def dead_tree(x, y, hgt, thick, z):
        s.tint_area(x + 14, y + 2, 26, 7, "#000000", 0.4)
        s.cv.ell(x, y - 1, thick * 2, 4, trunk, z=z + 4, rz=3)
        s.cv.cap(x, y, x + 3, y - hgt, thick, thick * 0.4, trunk, z0=z)
        rng2 = random.Random(int(x))
        for k in range(7):
            t = 0.25 + 0.7 * rng2.random()
            bx, by = x + 3 * t, y - hgt * t
            d = -1 if k % 2 else 1
            ex, ey = bx + d * (14 + rng2.random() * 18), by - 8 - rng2.random() * 14
            s.cv.cap(bx, by, bx + d * 6, by - 4, thick * 0.5, thick * 0.35, trunk, z0=z + 1)
            s.cv.cap(bx + d * 6, by - 4, ex, ey, thick * 0.35, 0.8, trunk, z0=z + 1)
            s.cv.cap(ex, ey, ex + d * 5, ey - 6, 0.9, 0.5, trunk, z0=z + 1)
    dead_tree(468, 252, 120, 8, 400)
    dead_tree(300, 98, 52, 4, 20)
    dead_tree(210, 108, 60, 4.5, 30)
    dead_tree(24, 150, 90, 6, 120)
    for (x, y, rx, ry) in ((250, 280, 22, 10), (320, 276, 14, 7), (110, 276, 16, 8)):
        s.stone(x, y, rx, ry, stonedk, z=300)
    s.band(110, 50, "#a9bfd0", 0.5, seed=11, wavelength=90, over_objects=True)
    s.band(168, 28, "#8ea6b8", 0.40, seed=13, wavelength=80, drift=3)
    s.band(244, 26, "#8ea6b8", 0.32, seed=15, wavelength=70, drift=6)
    s.band(280, 14, "#7e96aa", 0.35, seed=17, wavelength=60, drift=2, over_objects=True)
    return s.render()


def clareira():
    s = Scene(404)
    leaf, leafdk, trunk = mats(["#07140a", "#10271a", "#1a3f27", "#2a5b36", "#417d46", "#63a458", "#92cd72"],
                               ["#050e08", "#0a1b11", "#122f1d", "#1e4829", "#2e663a", "#44864a"],
                               ["#0c0805", "#1a110a", "#2d1e12", "#46301b", "#634726", "#846234", "#a68345"], seed=60, leaf_noise=0.2)
    stone = Mat(["#0f1211", "#202522", "#363d37", "#525b52", "#75806f", "#9eaa8d"], noise=0.15, dith=0.3, seed=31, gamma=1.1)
    moss = Mat(["#0e2410", "#1a4017", "#2d6322", "#468a31", "#6aae45", "#96cf62"], noise=0.22, dith=0.4, seed=32, contour=0)
    void = Mat(["#030201", "#080503", "#110a05"], noise=0.04, dith=0.1, contour=0, seed=33)
    glow = Mat(["#5a2a0a", "#9a4a12", "#d9822a", "#ffb43e", "#ffe28a"], noise=0.04, dith=0.2, contour=0, seed=34)
    root = Mat(["#0e0906", "#1c130b", "#2f2113", "#483220", "#654a2c", "#85643b"], noise=0.15, sx=1, sy=6, dith=0.3, seed=35, gamma=1.2)
    s.fill_rect(0, 0, W, 110, ["#050d07", "#0a1a0d", "#112a15", "#1a3d20"], scale=(26, 16), seed=7)
    s.ground(["#161d0f", "#1f2a13", "#2b3b19", "#3a4e20", "#4b6228", "#617c33"], 84, scale=(40, 28), contrast=1.2, grad=0.2)
    s.tint_area(256, 190, 210, 62, "#3a2a12", 0.45, soft=0.75)
    s.tint_area(256, 188, 170, 50, "#6a4a1a", 0.30, soft=0.8)
    s.tint_area(256, 180, 120, 40, "#f2d27a", 0.20, soft=0.85)
    s.speckle(["#8a6a2a", "#b38b3a", "#5c4318"], 340, 110, H)
    s.blades("#6aae45", "#1f3f16", 360, 100, H, tall=3)
    s.blades("#96cf62", "#2d6322", 90, 100, H, tall=3)
    s.flowers(["#ffe9a0", "#ffd07a"], "#fff3c4", 22, 150, H, stem="#2a4a1a")

    def root_path(pts, widths, z):
        for i in range(len(pts) - 1):
            s.cv.cap(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], widths[i], widths[i + 1], root, z0=z, z1=z)
    s.tint_area(256, 128, 170, 16, "#000000", 0.5)
    s.tint_area(256, 160, 130, 22, "#000000", 0.25, soft=0.8)
    # tronco gigante: sobe alem da borda superior e abre em raizes baixas e grossas ao nivel do chao
    s.cv.ell(256, 50, 84, 90, trunk, z=40, rz=40)
    s.cv.ell(256, 112, 118, 24, trunk, z=44, rz=20)
    root_path([(196, 112), (160, 122), (122, 130), (92, 140)], [20, 15, 11, 6], 36)
    root_path([(316, 112), (352, 122), (390, 130), (420, 140)], [20, 15, 11, 6], 36)
    root_path([(226, 120), (206, 134), (186, 146)], [12, 8, 4], 38)
    root_path([(286, 120), (306, 134), (326, 146)], [12, 8, 4], 38)
    # oco em arco, com brasa no fundo
    s.cv.ell(256, 104, 24, 36, glow, z=100, rz=4)
    s.cv.ell(256, 97, 19, 28, void, z=110, rz=4)
    for (x, y, c) in ((250, 112, "#ffb43e"), (258, 116, "#ffe28a"), (262, 110, "#d9822a"), (252, 118, "#ffe28a"), (246, 114, "#d9822a")):
        s.cv.dot(x, y, c, z=900)
    rng = random.Random(21)
    for i in range(26):
        x = -10 + i * 21 + rng.randint(-6, 6)
        y = 8 + rng.randint(-8, 22)
        s.bush(x, y, 30, 22, leaf, leafdk, z=200 + y * 0.5, count=6, shadow=False)
    for (x0, x1, y0, y1) in ((96, 40, 60, 12), (416, 470, 64, 8)):
        s.cv.cap(x0, y0, x1, y1, 9, 4, trunk, z0=150)
    for k in range(10):
        a = math.pi * (0.05 + 0.9 * k / 9.0) + math.pi
        x = 256 + math.cos(a) * 238
        y = 196 - math.sin(a) * 82
        sz = 8 + (1 - abs(math.sin(a))) * 4 + (y - 120) * 0.05
        s.tint_area(x + sz * 0.7, y + 1, sz * 1.4, 4, "#000000", 0.45)
        s.cv.ell(x, y - sz * 1.4, sz * 0.8, sz * 1.5, stone, z=40 + y, rz=6)
        s.cv.ell(x - sz * 0.2, y - sz * 2.5, sz * 0.6, sz * 0.4, moss, z=48 + y, rz=2)
        s.cv.ell(x + sz * 0.1, y - 2, sz * 0.9, 2, moss, z=50 + y, rz=1)
    s.bush(30, 270, 50, 22, leaf, leafdk, z=500, count=9)
    s.bush(488, 268, 54, 24, leaf, leafdk, z=500, count=9)
    s.cv.cap(0, 250, 60, 292, 7, 3, root, z0=450)
    s.cv.cap(512, 240, 440, 292, 8, 3, root, z0=450)
    for (x0, x1) in ((150, 260), (300, 400)):
        s.tint_poly([(x0 + 10, 70), (x0 + 44, 70), (x1 + 20, 270), (x0 - 40, 270)], "#ffe9a0", 0.18, noise=1.1)
    s.band(110, 40, "#ffe4a0", 0.22, seed=3, wavelength=90, over_objects=True)
    for i in range(34):
        x = rng.randint(40, 470)
        y = rng.randint(120, 270)
        s.cv.dot(x, y, "#fff3a8", z=950)
        if i % 3 == 0:
            s.cv.dot(x + 1, y, "#e0c24a", z=950)
    return s.render()
