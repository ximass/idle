"""Pinturas pixeladas para Lenhador e Herbologia, em tela nativa de 512 × 256."""
import math
from pathlib import Path

from engine import Mat
from scenery import Scene, W, mats, stone_mat


ASSETS = Path(__file__).resolve().parents[4] / "apps/web/src/assets/professions"


def woodcutting():
    s = Scene(841)
    cv, rng = s.cv, s.rng
    leaf, dark, trunk = mats(
        ["#142418", "#26382a", "#375235", "#4c643f", "#6b8150", "#91a467", "#afba7b"],
        ["#0b1a11", "#18281c", "#253b28", "#354b2e", "#495c35"],
        ["#17130f", "#292019", "#423226", "#5e4631", "#795d40", "#9a7954"],
        seed=81,
    )
    distant, distant_dark, distant_trunk = mats(
        ["#263c37", "#334c42", "#405d4c", "#56715a", "#71896d"],
        ["#1b302d", "#29403a", "#3b5146", "#4d6253"],
        ["#252a26", "#3c4236", "#525346", "#6a6251"], seed=41,
    )
    pale_leaf = Mat(["#60734b", "#899963", "#a8b478"], noise=0.25, dith=0.4, contour=0)
    rock = stone_mat(["#282c25", "#41443a", "#53594d", "#6b6d5e", "#83846e"], 16)
    s.fill_rect(0, 0, W, 136, ["#384d45", "#4d6252", "#637760", "#768467", "#888d68"], scale=(51, 20), seed=120)
    s.ground(["#303923", "#38432a", "#414c2e", "#4b5733", "#566139", "#62683c"], 73,
             scale=(49, 36), contrast=1.04, grad=0.16)
    s.tint_area(303, 116, 150, 50, "#b8a767", 0.24, soft=0.72)
    s.tint_area(252, 196, 146, 65, "#666044", 0.32, soft=0.8)
    s.tint_area(30, 186, 105, 60, "#14241b", 0.28, soft=0.7)
    s.tint_area(478, 182, 85, 71, "#14251a", 0.29, soft=0.7)
    s.path([(222, 261), (240, 221), (259, 185), (270, 154), (279, 126), (302, 95)],
           [105, 89, 76, 50, 30, 8],
           ["#434331", "#4a4933", "#525039", "#59563d", "#605c42"],
           ["#494d31", "#454e32"], seed=29)
    s.blades("#71854e", "#3d502f", 220, 105, 253, 0, 112, tall=5)
    s.blades("#7c8850", "#3f532e", 215, 100, 254, 393, W, tall=5)
    s.blades("#676d43", "#414832", 140, 110, 256, tall=3)
    s.speckle(["#616041", "#575439", "#514c34", "#66613f"], 270, 100, 256)

    for x in range(-11, 528, 18):
        y = rng.randint(69, 80)
        s.bush(x, y, rng.randint(17, 26), rng.randint(4, 9), distant_dark, distant_dark,
               z=2, count=6, shadow=False)
    for _ in range(20):
        x = rng.randint(-10, W + 5)
        y = rng.randint(73, 109)
        s.tree(x, y, rng.randint(55, 92), rng.randint(18, 31), rng.randint(18, 35),
               distant_trunk, distant, distant_dark, lean=rng.randint(-7, 7), trunk_w=rng.uniform(1.8, 2.9),
               blobs=7, shadow=False, z=y * 0.23, branches=2)
    s.band(77, 21, "#c4bc92", 0.33, seed=13, wavelength=63, over_objects=True)
    for x, y, h, w, rx in [(30, 179, 146, 8.5, 52), (491, 176, 152, 8.5, 51),
                              (83, 130, 107, 5.0, 33), (421, 125, 100, 5.2, 34),
                              (-16, 220, 170, 11, 54), (520, 223, 161, 12, 53)]:
        s.tree(x, y, h, rx, 33, trunk, leaf, dark, lean=6 if x < W / 2 else -6, trunk_w=w,
               blobs=11, z=50 + y, branches=5, hi=pale_leaf)
    for x, y, rx in [(26, 151, 27), (103, 108, 27), (449, 129, 30), (504, 201, 29), (14, 237, 31)]:
        s.bush(x, y, rx, 9, leaf, dark, z=80 + y, hi=pale_leaf)

    bark = Mat(["#2a2118", "#473224", "#59402a", "#735337", "#8f6a46", "#ac865b"],
               noise=0.20, sx=7, sy=1, dith=0.28, seed=17)
    bark_rim = Mat(["#39291d", "#62442b", "#815d3a", "#ab8353"], noise=0.16, dith=0.4, seed=33)
    cut = Mat(["#644a30", "#8c6942", "#ae8551", "#c4a16b", "#d9ba83"], noise=0.13, dith=0.3, seed=21)

    def log(x, y, length, radius, slope, z):
        # A face voltada à câmera leva o anel de casca antes da madeira e das fibras.
        s.tint_area(x + length * 0.42, y + radius * 0.72, length * 0.68, radius * 0.78, "#191b14", 0.44)
        cv.cap(x, y, x + length, y + slope, radius * 0.87, radius, bark, z0=z)
        for dy in (-0.5, -0.31, 0.13, 0.41, 0.66):
            xx = x + rng.randint(6, 16)
            end = x + length - rng.randint(6, 14)
            yy = y + radius * dy
            cv.line(xx, yy, end, yy + slope * 0.8, rng.choice(["#61482e", "#8e6b45", "#463526"]), z=z + 8)
        cx, cy = x + length - 1, y + slope
        cv.ell(cx, cy, radius * 0.59, radius, bark_rim, z=z + 11, rz=radius * 0.5)
        cv.ell(cx, cy - 0.2, radius * 0.47, radius * 0.84, cut, z=z + 16, rz=radius * 0.48)
        for rate in (0.34, 0.58, 0.72):
            for seg in range(27):
                a = seg / 27 * math.tau
                if seg in (2, 17) or rng.random() < .13:
                    continue
                cv.dot(round(cx + math.cos(a) * radius * 0.42 * rate), round(cy + math.sin(a) * radius * rate),
                       "#977447" if seg < 16 else "#af8a55", z=z + 27)
        cv.dot(round(cx), round(cy), "#7e5c38", z=z + 28)

    for x, y, length, radius, slope in [
        (22, 167, 80, 8, 12), (12, 170, 79, 8, 15), (32, 158, 67, 7, 14),
        (15, 159, 73, 7, 14), (24, 149, 67, 7, 14), (409, 171, 62, 9, 12),
        (423, 183, 52, 9, 10), (405, 190, 66, 8, 12),
    ]:
        log(x, y, length, radius, slope, 360 + y)

    for x, y, size in [(62, 213, 9), (450, 135, 7), (122, 136, 6), (482, 235, 11)]:
        s.tint_area(x + 6, y + 1, size * 1.35, size * .58, "#161e15", .49)
        cv.cap(x, y - size * .75, x, y - 1, size * .77, size, trunk, z0=760)
        cv.ell(x, y - size * .85, size, size * .51, bark_rim, z=774, rz=size * .51)
        cv.ell(x, y - size * .88, size * .83, size * .38, cut, z=786, rz=size * .38)
        for dx in (-4, 4, 6):
            cv.line(x + dx, y - 4, x + dx + 1, y + 2, "#4c3927", z=801)

    for _ in range(37):
        x = rng.choice([rng.randint(26, 120), rng.randint(400, 502)])
        y = rng.randint(191, 248)
        if rng.random() < .28:
            s.stone(x, y, rng.uniform(2, 7), rng.uniform(1.4, 4), rock, z=815 + y)
        else:
            cv.line(x, y, x + rng.randint(1, 5), y - rng.randint(0, 2), rng.choice(["#866141", "#675039", "#92704a"]), z=820 + y)

    return s.render().crop((0, 0, W, 256))


def herbalism():
    s = Scene(846)
    cv, rng = s.cv, s.rng
    leaf, dark, _branch = mats(
        ["#19382e", "#28513b", "#3e6b49", "#587f52", "#77955c", "#a4ac73"],
        ["#13281f", "#243e2f", "#35513a", "#4b6544"],
        ["#201e19", "#353127", "#4b4538", "#645c46", "#84785b"], seed=62,
    )
    pale = Mat(["#668464", "#95a97c", "#b4bd89"], noise=0.2, dith=0.4, contour=0)
    stone = stone_mat(["#313834", "#444e47", "#59655a", "#707c6d", "#919680"], 67)
    s.fill_rect(0, 0, W, 104, ["#5d7d80", "#718d8a", "#829a8e", "#a0a897", "#b5b5a0"], scale=(71, 29), seed=35)
    for pts, palette, seed in [
        ([(0, 53), (47, 23), (82, 42), (145, 15), (194, 46), (240, 37), (286, 54), (326, 32), (364, 53),
          (427, 19), (475, 43), (512, 29), (512, 105), (0, 105)], ["#485e63", "#5c7577", "#6d8684", "#829790", "#9ba69a"], 51),
        ([(0, 64), (66, 51), (136, 67), (190, 49), (239, 64), (289, 52), (327, 73), (386, 69), (452, 49),
          (512, 52), (512, 106), (0, 106)], ["#394e48", "#486059", "#587167", "#698276", "#839285"], 62),
    ]:
        cv.poly(pts, Mat(palette, noise=0.14, dith=0.55, seed=seed, contour=0), bevel=16, z=-100)

    s.ground(["#354b37", "#405640", "#4c6348", "#586e50", "#667855", "#79845e"], 83,
             scale=(50, 32), contrast=1.0, grad=0.11)
    s.tint_area(315, 120, 124, 43, "#acb68b", .19, soft=.8)
    s.tint_area(245, 196, 145, 59, "#657154", .22, soft=.7)
    s.path([(254, 262), (260, 219), (257, 184), (243, 149), (257, 116), (296, 88)],
           [112, 89, 76, 44, 28, 6],
           ["#454f3d", "#4e5843", "#56614a", "#5e6a52", "#687357"], ["#4b5c41", "#4e6247"], seed=37)
    s.blades("#81916b", "#405d3e", 170, 102, 254, tall=4)
    s.speckle(["#5e6f53", "#6b7a5b", "#707b59", "#52644a"], 235, 99, 256)
    for x in range(-8, 525, 20):
        y = rng.randint(79, 100)
        s.bush(x, y, rng.randint(16, 27), rng.randint(5, 13), leaf, dark, z=8 + y, count=7, shadow=False)
    s.band(86, 21, "#a4b8a5", .31, seed=24, wavelength=77, over_objects=True)

    flowers = [
        ("#637278", "#9088a9", "#b5a9cf", "#e0cef0"),  # erva roxa
        ("#805154", "#b16c6d", "#d58e86", "#eeb1a0"),  # flores silvestres rosas
        ("#747553", "#9a965f", "#bbb571", "#ddd589"),  # flores amarelas
        ("#697065", "#9ea999", "#b6c1a7", "#d5dac2"),  # folhas prateadas
    ]

    def herb(x, y, size, colors, z):
        stem, petal, mid, high = colors
        for _ in range(rng.randint(3, 6)):
            dy = rng.randint(4, size)
            dx = rng.randint(-size // 2, size // 2)
            root = (x + rng.randint(-2, 2), y)
            cv.line(*root, x + dx, y - dy, "#32523c", z=z)
            cv.line(x + (root[0] - x) // 2, y - 1, x + dx // 2 - 3, y - dy // 2, "#68885a", z=z + 1)
            cv.line(x + dx // 2 + 1, y - dy // 2, x + dx // 2 + 3, y - dy // 2 - 2, stem, z=z + 2)
            for a, b, c in [(0, 0, high), (-1, 0, mid), (1, 0, petal), (0, -1, mid), (0, 1, petal)]:
                cv.dot(x + dx + a, y - dy + b, c, z=z + 5)

    def bed(cx, cy, rx, ry, color_id, count):
        s.tint_area(cx, cy + 2, rx + 5, ry + 3, "#2f3d2c", .38)
        for i in range(15):
            a = i * math.tau / 15 + rng.uniform(-.13, .13)
            x, y = cx + math.cos(a) * rx, cy + math.sin(a) * ry
            if rng.random() < .22:
                continue
            s.stone(x, y, rng.uniform(3.1, 7.4), rng.uniform(2.1, 4.4), stone, z=280 + y, shadow=.18)
        for i in range(count):
            a = rng.random() * math.tau
            d = math.sqrt(rng.random()) * .91
            x, y = round(cx + math.cos(a) * rx * d), round(cy + math.sin(a) * ry * d)
            palette = flowers[color_id if i % 7 else (color_id + 1) % len(flowers)]
            herb(x, y, rng.randint(6, 15), palette, 285 + y)

    for bed_args in [(93, 129, 51, 16, 2, 25), (422, 121, 44, 14, 3, 26),
                     (50, 174, 61, 20, 0, 39), (465, 166, 56, 19, 1, 36),
                     (108, 211, 48, 16, 1, 32), (420, 220, 62, 19, 0, 42)]:
        bed(*bed_args)
    for x, y, size in [(12, 230, 28), (504, 243, 34), (31, 104, 20), (490, 100, 24), (152, 253, 35)]:
        s.bush(x, y, size, 10, leaf, dark, z=690 + y, hi=pale)
        for _ in range(5):
            herb(x + rng.randint(-size, size), y + rng.randint(4, 7), rng.randint(7, 13), rng.choice(flowers), 720 + y)
    for x, y in [(16, 160), (493, 144), (495, 198), (97, 237), (354, 113), (26, 133)]:
        s.stone(x, y, rng.randint(5, 13), rng.randint(4, 8), stone, z=750 + y)
    return s.render().crop((0, 0, W, 256))


if __name__ == "__main__":
    ASSETS.mkdir(parents=True, exist_ok=True)
    for painter in (woodcutting, herbalism):
        painter().save(ASSETS / f"{painter.__name__}.png", optimize=True)
