"""Gera os cinco interiores das oficinas da Capital (Pillow, sem fontes externas)."""

from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

W, H = 512, 256
OUT = Path(__file__).resolve().parents[4] / "apps/web/src/assets/professions"
ROOMS = {
    "blacksmithing": ((65, 60, 56), (79, 67, 57), (255, 144, 61)),
    "carpentry": ((76, 62, 45), (84, 63, 43), (252, 197, 113)),
    "tailoring": ((69, 59, 65), (76, 61, 54), (246, 156, 170)),
    "jewelcrafting": ((52, 64, 62), (66, 67, 57), (118, 203, 170)),
    "alchemy": ((58, 65, 53), (61, 65, 53), (141, 212, 119)),
}


def tone(color, amount):
    return tuple(max(0, min(255, value + amount)) for value in color)


class Workshop:
    def __init__(self, index, palette):
        self.rng = Random(260407 + index)
        self.wall, self.floor, self.glow_color = palette
        self.im = Image.new("RGB", (W, H), "#211b18")
        self.d = ImageDraw.Draw(self.im)

    def tile(self, rect, color, scatter=8):
        x0, y0, x1, y1 = rect
        self.d.rectangle(rect, fill=color)
        self.d.line((x0, y1, x1, y1), tone(color, -15))
        self.d.line((x0, y0, x1, y0), tone(color, 17))
        for _ in range((x1 - x0) * (y1 - y0) // 3):
            x = self.rng.randrange(x0, x1)
            y = self.rng.randrange(y0, y1)
            self.d.point((x, y), tone(color, self.rng.randint(-scatter, scatter)))

    def timber(self, x, y, w, h, color=(77, 51, 36)):
        self.tile((x, y, x + w, y + h), color, 18)
        horizontal = w > h
        for _ in range((w + h) // 5):
            u = self.rng.randrange(x, x + w)
            v = self.rng.randrange(y, y + h)
            ln = self.rng.randint(2, 18)
            self.d.line((u, v, min(u + ln, x + w) if horizontal else u,
                         v if horizontal else min(v + ln, y + h)),
                        tone(color, self.rng.choice((-19, -14, 9, 12))))

    def shell(self, variant):
        for row, y in enumerate(range(4, 157, 12)):
            for x in range(-20 if row % 2 else -5, W, 29):
                self.tile((x, y, x + 27, y + 10),
                          tone(self.wall, self.rng.randint(-13, 12) + y // 18), 14)
        y, row = 155, 0
        while y < H:
            depth = y - 150
            h = 5 + depth // 8
            width = 28 + depth // 5
            if variant in {"carpentry", "tailoring"}:
                width *= 2
            x = -width // 2 if row % 2 else -3
            while x < W:
                c = tone(self.floor, self.rng.randint(-9, 9) + depth // 12)
                self.tile((x, y, x + width - 2, y + h - 1), c, 11)
                if variant in {"carpentry", "tailoring"}:
                    self.d.line((x + 3, y + h // 2, x + width - 9, y + h // 2), tone(c, -8))
                x += width
            y += h
            row += 1
        for x in (-3, 166, 333, 500):
            self.timber(x, 0, 12, 158)
            for y in (19, 42, 142, 151):
                self.d.ellipse((x + 4, y, x + 7, y + 2), fill="#201a15")
        self.timber(0, 0, 512, 16)
        self.timber(0, 146, 512, 8, (64, 43, 31))
        for x in (3, 496):
            for n in range(9):
                self.timber(x + (n if x == 3 else -n), 24 + 4*n, 17, 6)

    def arch(self, x, y, w, h, fill, rim=(89, 79, 66)):
        d = self.d
        d.rounded_rectangle((x, y, x+w, y+h), radius=w//2, fill=rim, outline="#28221b", width=2)
        d.rounded_rectangle((x+6, y+7, x+w-6, y+h-4), radius=w//2-6, fill=fill)
        for i in range(7):
            d.line((x+1, y+w//2+8*i, x+6, y+w//2+8*i), tone(rim, -21))
            d.line((x+w-6, y+w//2+8*i, x+w-1, y+w//2+8*i), tone(rim, -21))

    def window(self, x, y, w=48, h=64):
        self.arch(x, y, w, h, "#354944")
        for i in range(6):
            x0 = x+9+i*5
            self.d.line((x0, y+32, x0+7, y+57), fill="#596a51", width=2)
        self.timber(x+w//2-1, y+11, 3, h-13, (50, 46, 36))
        self.timber(x+5, y+h//2, w-10, 3, (47, 43, 32))
        self.timber(x-4, y+h-1, w+8, 5, (93, 77, 58))

    def bench(self, x, y, w):
        self.d.ellipse((x-9, y+26, x+w+9, y+43), fill="#29231d")
        self.timber(x+6, y+4, 7, 32)
        self.timber(x+w-13, y+4, 7, 32)
        self.timber(x+5, y+22, w-10, 4)
        self.timber(x, y, w, 7, (119, 82, 54))

    def bottle(self, x, y, scale, color):
        d = self.d
        s = scale
        d.rounded_rectangle((x-3*s, y-6*s, x+3*s, y), radius=2*s, fill="#263632",
                            outline="#191c17")
        d.rectangle((x-s, y-9*s, x+s, y-5*s), fill="#48534a")
        d.rectangle((x-s, y-10*s, x+s, y-9*s), fill="#9a7653")
        d.rounded_rectangle((x-2*s, y-4*s, x+2*s, y-s), radius=s, fill=color)
        d.line((x-2*s, y-5*s, x-s, y-6*s), tone(color, 35))

    def globe(self, x, y, radius, strength=0.4):
        px = self.im.load()
        for sy in range(max(0, y-radius), min(y+radius, H)):
            for sx in range(max(0, x-radius), min(x+radius, W)):
                f = max(0, 1 - ((sx-x)**2 + (sy-y)**2)**0.5 / radius) ** 2 * strength
                if f:
                    p = px[sx, sy]
                    px[sx, sy] = tuple(round(a+(b-a)*f) for a, b in zip(p, self.glow_color))

    def lantern(self, x, y):
        d = self.d
        d.line((x, 15, x, y-3), "#201b15", width=2)
        d.polygon(((x-7,y), (x,y-5), (x+7,y), (x+5,y+11), (x-5,y+11)), fill="#261c14")
        d.rectangle((x-3, y+1, x+3, y+8), fill="#d0823d")
        d.line((x, y+2, x, y+7), "#fff1aa")
        self.globe(x, y+6, 67, .34)

    def smith(self):
        d = self.d
        self.timber(58, 10, 45, 84, (68, 59, 53))
        self.arch(30, 68, 100, 86, "#3d2018", (101, 83, 68))
        d.ellipse((45, 135, 115, 148), fill="#241913")
        for _ in range(33):
            x = self.rng.randint(49, 111)
            y = self.rng.randint(132, 143)
            d.point((x,y), self.rng.choice(("#a84c25","#2a1d16","#e87228")))
        for x, h in ((55,18), (65,26), (76,32), (87,24), (99,19)):
            d.polygon(((x-5,138), (x+1,138-h), (x+7,138)), fill="#cf5222")
            d.polygon(((x-2,138), (x+2,143-h), (x+5,138)), fill="#ffb455")
        self.globe(81, 132, 116, .53)
        self.window(228, 42)
        self.bench(367, 125, 114)
        for x in (380, 406, 434, 461):
            d.line((x, 66, x+12, 102), "#352820", width=4)
            d.line((x-5, 72, x+7, 67), "#81817a", width=4)
        d.polygon(((383,118),(397,115),(404,112),(455,112),(446,121),(435,124),(435,135),
                   (408,135),(408,125),(397,123)), fill="#282b2d")
        d.line((401,115,451,112), "#9b9a8f", width=2)

    def carpentry(self):
        d = self.d
        self.window(212, 35, 86, 68)
        for x, height in ((29, 99), (45, 75), (59, 113), (76, 85), (91, 108)):
            self.timber(x, 147-height, 12, height, (112, 77, 47))
        for y in (139, 149):
            self.timber(17, y, 125, 6, (101, 63, 42))
        for x, y in ((22,160),(41,160),(60,160),(80,160),(32,149),(51,149),(70,149)):
            d.ellipse((x,y,x+18,y+13), fill="#4a3327", outline="#211810")
            d.ellipse((x+3,y+2,x+15,y+11), fill="#a8794e", outline="#694630")
            d.ellipse((x+6,y+4,x+12,y+9), outline="#755039")
        self.bench(361, 131, 120)
        self.timber(368, 95, 107, 5)
        d.polygon(((381,73),(462,71),(454,79),(399,90),(386,88)), fill="#717b76")
        d.line((397,88,451,78), "#c0bdb0", width=2)
        d.rounded_rectangle((371,70,395,87), radius=4, fill="#9f5f34")
        d.ellipse((375,74,385,80), fill="#372922")
        for x in (382, 407, 432):
            self.timber(x, 120, 28, 4, (142, 103, 64))
        self.lantern(134, 68)

    def tailoring(self):
        d = self.d
        self.window(228, 36, 57, 61)
        self.timber(21, 28, 122, 6)
        for j, c in enumerate(((125,65,72),(82,93,105),(139,111,68),(73,107,94))):
            x = 24 + 29*j
            h = (112,89,97,77)[j]
            d.polygon(((x,36),(x+25,36),(x+27,h+19),(x+2,h+25)), fill=c)
            for off, delta in ((4,-30),(8,18),(14,-12),(21,12)):
                d.line((x+off,37,x+off+1,h+18), tone(c,delta), width=2)
            for y in range(48,h+20,12):
                d.polygon(((x+12,y-3),(x+16,y),(x+12,y+3),(x+8,y)), outline=tone(c,20))
            d.line((x+3,h+21,x+24,h+16), "#cfb07e", width=2)
        self.bench(356, 134, 123)
        self.timber(353, 85, 131, 6)
        for i, c in enumerate(("#8b4159","#be8a72","#84928a","#b29451","#5c8c82","#a4748d")):
            x = 359+i*20
            d.rectangle((x,69,x+10,84), fill=c)
            for y in range(70, 84, 3):
                d.line((x,y,x+9,y), "#463737")
            d.ellipse((x-1,66,x+11,71), fill="#ae906d")
        d.polygon(((369,130),(416,125),(449,133),(434,149),(384,146)), fill="#a6737e")
        d.line((372,132,418,129,444,134,432,147), "#d1a8a1", width=2)
        self.lantern(319, 66)

    def jewelry(self):
        d = self.d
        self.window(229, 37)
        self.arch(28, 34, 113, 114, "#302f2b", (86, 77, 54))
        for y in (89, 117, 141):
            self.timber(34, y, 101, 5)
            for j, color in enumerate(("#669986","#bb7667","#6b8ba6","#b6a366")):
                x = 45+j*23
                d.arc((x-5,y-13,x+5,y-2), start=25, end=330, fill="#b89c60", width=2)
                d.polygon(((x,y-10),(x+4,y-7),(x,y-4),(x-4,y-7)), fill=color)
                d.point((x-1,y-8), "#e2d4a5")
        self.bench(355, 135, 126)
        d.polygon(((364,135),(376,117),(459,117),(475,135)), fill="#9a7347")
        d.polygon(((371,133),(380,120),(457,120),(467,133)), fill="#375856")
        for j, c in enumerate(("#4f9586","#a56b5b","#9a95a4","#c1ac6a","#557894")):
            x = 386+j*16
            d.polygon(((x,121),(x+5,125),(x,130),(x-5,125)), fill=c, outline="#b59f64")
        self.lantern(415, 58)

    def alchemy(self):
        d = self.d
        self.window(224, 34, 53, 67)
        for y in (66, 98, 130):
            self.timber(22, y, 127, 6)
            for j, c in enumerate(((88,138,100),(133,82,103),(105,133,142),(157,125,69))):
                self.bottle(40+j*29, y, self.rng.choice((2,2,3)), c)
        self.bench(349, 132, 133)
        self.bottle(467, 130, 2, (109, 141, 100))
        d.line((412,94,423,77,445,84,454,110), "#ad8857", width=3)
        d.rectangle((407,91,416,106), fill="#62765b", outline="#222a21")
        d.ellipse((392,100,433,131), fill="#364938", outline="#222b23", width=2)
        d.pieslice((397,102,429,126), 4, 178, fill="#689448")
        d.arc((395,101,429,128), 175, 250, fill="#9db98e", width=2)
        for x,y in ((404,114),(413,121),(408,105),(417,112)):
            d.ellipse((x,y,x+2,y+2), fill="#b2d976")
        self.globe(411, 117, 79, .46)
        for j in range(5):
            x, y = 365+j*11, 47+(j%2)*4
            d.line((x,16,x,y+10), "#73634c")
            d.ellipse((x-3,y,x+3,y+10), fill="#718149")
            d.ellipse((x-4,y+5,x+4,y+13), fill="#4e683e")

    def finish(self):
        # Preserva o centro livre: escurece apenas as extremidades do cenário.
        px = self.im.load()
        for y in range(H):
            for x in range(W):
                dark = int((abs(x-256)/256)**3 * 14 + max(0, 28-y)*.62)
                px[x, y] = tone(px[x, y], -dark)
        return self.im


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    methods = ("smith", "carpentry", "tailoring", "jewelry", "alchemy")
    for i, ((profession, palette), method) in enumerate(zip(ROOMS.items(), methods)):
        scene = Workshop(i, palette)
        scene.shell(profession)
        getattr(scene, method)()
        scene.finish().quantize(colors=256, method=Image.Quantize.MAXCOVERAGE,
                                dither=Image.Dither.NONE).save(
            OUT / (profession + ".png"), optimize=True
        )


if __name__ == "__main__":
    main()
