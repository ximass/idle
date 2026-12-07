"""Gera a galeria subterrânea de Mineração (512 × 288, sem antialias)."""
from math import atan2, cos, hypot, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw
from engine import bayer, h2, hexc, vnoise

W, H = 512, 288
STONE = ["10121a", "171a23", "20242e", "292d37", "353946", "424552", "51515a", "625d61"]
FLOOR = ["1d1b21", "27252b", "302b30", "3b3336", "473b3b", "53443f", "5e4e47"]
LIGHTS = [(106, 105, 76, 67), (423, 87, 86, 79)]


def warmth(x, y):
    return max(0.0, 1 - min(hypot((x-u)/rx, (y-v)/ry) for u, v, rx, ry in LIGHTS))


def surface(x, y, face, floor=False):
    warm = warmth(x, y)
    grain = (vnoise(x/27, y/17, 4) + vnoise(x/8, y/4, 61)*0.42 - 0.74)
    level = face + 2.9*grain + warm*1.8 + bayer(x, y)*0.52 + h2(x, y, 73)*0.28
    palette = FLOOR if floor else STONE
    color = hexc(palette[max(0, min(len(palette)-1, int(level)))])
    lamp = int(warm*5)*4
    return (color[0]+lamp, color[1]+lamp//3, color[2]-lamp//4)


def beam(draw, a, b, width, seed, dark=False):
    rng = Random(seed)
    angle = atan2(b[1]-a[1], b[0]-a[0])
    nx, ny = -sin(angle), cos(angle)

    def point(end, offset):
        return tuple(round(p + n*offset) for p, n in zip(end, (nx, ny)))

    half = width/2
    draw.polygon([point(a, -half-1), point(b, -half-1), point(b, half+2), point(a, half+2)], fill="#171217")
    palette = ["#352720", "#4d372e", "#674638", "#775342"] if dark else ["#422c25", "#694437", "#875942", "#a36e4c"]
    for t in range(-width//2, width//2+1):
        frac = t / half
        draw.line([point(a, t), point(b, t)], palette[0 if frac > .73 else 3 if frac < -.73 else rng.choice((1, 2, 2))])
    for _ in range(width*3):
        s = rng.random()
        e = min(.99, s+rng.uniform(.02, .22))
        t = rng.uniform(-half+1, half-1)
        draw.line([point(tuple(p+(q-p)*f for p,q in zip(a,b)), t) for f in (s,e)], rng.choice(palette))
    for x, y in (a, b):
        draw.rectangle((x-2, y-2, x+2, y+2), fill="#322725")
        draw.point((x-1, y-1), fill="#c2a082" if not dark else "#806e67")


def lantern(draw, x, y):
    draw.line([(x, y-19), (x, y-11)], "#20171a", width=2)
    draw.polygon([(x-3,y-12),(x+3,y-12),(x+7,y-8),(x+6,y+8),(x-6,y+8),(x-7,y-8)], "#25191c")
    draw.rectangle((x-5,y-7,x+5,y+5), "#a15434")
    draw.rectangle((x-4,y-6,x+4,y+4), "#ed8b38")
    draw.polygon([(x-3,y+4),(x-2,y-2),(x,y-5),(x+3,y+3)], "#ffe99b")
    draw.line([(x-2,y-8),(x-2,y+6)], "#5d3930")
    draw.line([(x+3,y-8),(x+3,y+6)], "#5d3930")
    draw.rectangle((x-7,y+6,x+7,y+8), "#342128")
    draw.line([(x-4,y+6),(x+4,y+6)], "#a47855")


def render():
    image = Image.new("RGB", (W,H))
    draw = ImageDraw.Draw(image)
    pixels = image.load()
    rng = Random(743)
    opening = Image.new("1", image.size)
    ImageDraw.Draw(opening).polygon([(125,165),(128,100),(142,78),(164,62),(192,58),
        (220,66),(240,89),(243,108),(239,160),(221,183),(137,184)], 1)
    aperture = opening.load()
    for y in range(H):
        for x in range(W):
            ripple = 10*vnoise(x/58, 1.4, 12)
            base = 164 + ripple + (12 if x > 325 else 0)
            if y >= base:
                perspective = (y-base)/max(1, H-base)
                flat = 3.5 + .48*vnoise(x/78, y/23, 3) - .78*perspective
                flat -= 1.13*max(0, (abs(x-254)-172)/85)
                pixels[x,y] = surface(x, y, flat, True)
            elif aperture[x,y]:
                depth = max(0, (y-132)/57)
                side = abs(x-181)/55
                pixels[x,y] = surface(x,y,.30+side*1.05+depth*1.8)
            else:
                # The strata are offset where discontinuous fracture faces meet.
                trans = x + 0.16*y + 17*vnoise(x/67, y/45, 90)
                cell = int(trans//38)
                stripe = (y + 0.12*x + 15*vnoise(x/33,y/39,8) + 7*h2(cell,0,8)) % 23
                face = 3.4 + (1.25 if 2 < stripe < 7 else -.98 if stripe < 2 else -.54 if stripe > 20 else 0)
                face += 1.15*(h2(cell,int(y)//29,51)-.30)
                face += .56*max(0, (x-290)/222)
                face -= 2.55*max(0, (45-y)/45) + .8*max(0, (abs(x-256)-204)/52)
                if trans % 38 < 1.45 and h2(cell,int(y)//24,22) > .46:
                    face -= 1.1
                pixels[x,y] = surface(x,y,face)
    # Fractured slate plates at the periphery and small debris on the floor.
    for idx in range(109):
        x, y = rng.randrange(W), rng.randrange(H)
        if idx < 32:
            x = rng.choice((rng.randrange(0,61),rng.randrange(453,W)))
        if y >= 179 and 108 < x < 418 and rng.random() < .68:
            continue
        if aperture[x,y] or (y >= 165 and 122 < x < 241 and y < 210):
            continue
        scale = rng.randint(6,23) if x < 75 or x > 455 or y < 38 else rng.randint(3,9)
        height = rng.randint(max(2,scale//4), max(3,int(scale*.71)))
        a,b,c,d,e = (x-scale,y+height//3),(x-scale//3,y-height),(x+scale//2,y-height+2),(x+scale,y+height//3),(x+scale//2,y+height//2+2)
        seam = (x-scale//4,y+1)
        fall = y > 176
        k = 3.5 if fall else 3.6
        draw.polygon([a,b,c,d,e], surface(x,y,k-.9,fall))
        draw.polygon([a,b,c,seam], surface(x+6,y,k+1.4,fall))
        draw.polygon([c,d,e,seam], surface(x,y,k+.02,fall))
        draw.line([a,b,c], surface(x,y,k+1.7,fall))
        if scale > 9:
            draw.line([b,seam,e], surface(x,y,k-.42,fall))

    # A recessed drift and its near support leave the central floor free.
    for dx, dy, w in ((0,0,9),(-21,10,10)):
        beam(draw,(173+dx,94+dy),(158+dx,145+dy),w,10+dx,dark=True)
        beam(draw,(172+dx,95+dy),(206+dx,94+dy),w,20+dx,dark=True)
        beam(draw,(206+dx,95+dy),(213+dx,144+dy),w,30+dx,dark=True)
    beam(draw,(134,68),(113,178),13,20)
    beam(draw,(223,62),(244,175),13,29,dark=True)
    beam(draw,(126,67),(230,61),15,35)
    beam(draw,(128,91),(155,66),7,48)
    beam(draw,(229,86),(205,64),7,49,dark=True)
    beam(draw,(387,41),(373,166),14,55,dark=True)
    beam(draw,(468,41),(483,174),18,59)
    beam(draw,(373,39),(489,42),20,64)
    beam(draw,(388,68),(412,42),9,66)
    beam(draw,(469,75),(443,43),9,70)
    # Chipped copper seams, only in the outer walls.
    for x, y, lean in ((48,127,1),(448,135,-1),(487,113,1)):
        for j in range(19):
            dx = rng.randrange(-15,16)
            xx, yy = x+dx,y+int(.4*dx*lean)+rng.randrange(-5,6)
            color = rng.choice(("#765044","#ad7759","#b58362","#583c39","#8e6558"))
            draw.polygon([(xx-2,yy+1),(xx,yy-1),(xx+rng.randrange(1,5),yy-2),(xx+2,yy+1)], color)
            if rng.random() < .29:
                draw.point((xx+1,yy-1),"#d7a382")
    # Rails hug the cart lane instead of crossing the player landing.
    def track(f, offset):
        return round(172 - 158*f + offset*(.20+.80*f)), round(144 + 149*f)

    for i in range(13):
        f = (i / 12)**1.46
        a,b = track(f,-34),track(f,34)
        draw.line([(a[0],a[1]+3),(b[0],b[1]+3)], "#1a171c", width=2+int(4*f))
        draw.line([a,b], "#50382e", width=1+int(5*f))
        draw.line([(a[0]+1,a[1]-1),(b[0]-1,b[1]-1)], "#735243", width=1+int(f*2))
    for offset in (-24,24):
        a,b = track(0,offset),track(1,offset)
        draw.polygon([(a[0]-1,a[1]),(a[0]+1,a[1]),(b[0]+4,b[1]),(b[0]-4,b[1])], "#252630")
        draw.line([a,(b[0]-2,b[1])],"#7b7471",width=2)
        draw.line([(a[0]+1,a[1]+19),(b[0]+2,b[1])],"#514e55",width=2)
    # Abandoned ore cart, tucked into the left.
    draw.ellipse((25,229,94,247), "#241e23")
    for x in (47,78):
        draw.ellipse((x-9,224,x+8,242),"#18191e","#44383b",2)
        draw.ellipse((x-5,228,x+4,237),"#40363b","#695655")
        draw.line([(x-3,232),(x+3,232)],"#292329")
    draw.polygon([(28,205),(88,205),(91,211),(81,230),(38,231)], "#211d23")
    draw.polygon([(31,206),(85,207),(79,224),(40,226)], "#4b3936")
    draw.polygon([(33,208),(84,208),(80,214),(39,216)], "#795846")
    draw.line([(42,220),(79,219)],"#60483d",2)
    draw.line([(53,207),(56,227)],"#28242a",3)
    draw.line([(74,207),(72,225)],"#28242a",3)
    draw.polygon([(26,204),(37,198),(84,197),(92,204),(86,208),(33,208)],"#977256")
    draw.polygon([(33,203),(42,199),(80,199),(85,203),(79,205),(37,205)],"#28262b")
    for i in range(9):
        x = rng.randrange(37,79)
        y = rng.randrange(198,204)
        draw.polygon([(x-3,y+2),(x-2,y-2),(x+1,y-3),(x+4,y+1)],rng.choice(("#685053","#4f4449","#806454")))
    draw.line([(29,205),(87,205)],"#a2856b")
    lantern(draw,106,105)
    lantern(draw,423,87)
    return image


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[4]
    target = root / "apps/web/src/assets/professions/mine.png"
    target.parent.mkdir(parents=True, exist_ok=True)
    render().save(target, optimize=True)
    print(target)
