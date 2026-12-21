"""Escriba da Casa das Receitas: pixel art original, vista frontal (60×64).
Gerar com python3 docs/arte/geradores/m406/capital_recipes_front.py (sem dependências).
Topo da página direita (39,35), lombada (30,40), dedos (43,40), pés (30,61).
"""
from pathlib import Path
import struct
import zlib

W, H = 60, 64
P = dict(i="24202b", w="382437", v="583143", r="794555", m="995866",
         s="373941", b="49545a", c="647778", j="93a29a", a="654231",
         l="91613e", g="b89359", y="d0ae70", h="69433d", f="a3654f",
         k="c48562", u="deaa7e", n="efc99a", o="56444b", e="887873",
         t="b9a295", z="d0bbaa", q="b09572", p="dfc795", x="edd7aa")
palette = {k: bytes.fromhex(v) + b"\xff" for k, v in P.items()}
pix = [bytearray(W * 4) for _ in range(H)]


def dot(x, y, color):
    if 0 <= x < W and 0 <= y < H:
        pix[y][x * 4:x * 4 + 4] = palette[color]


def segment(a, b, color):
    x, y = a
    X, Y = b
    dx, dy = abs(X-x), -abs(Y-y)
    sx, sy = (1 if x<X else -1), (1 if y<Y else -1)
    err = dx + dy
    while True:
        dot(x, y, color)
        if (x,y) == (X,Y):
            return
        e = err*2
        if e >= dy:
            err += dy
            x += sx
        if e <= dx:
            err += dx
            y += sy


def coords(data):
    return [tuple(map(int, pair.split(','))) for pair in data.split()]


def line(col, data):
    pts = coords(data)
    if len(pts) == 1:
        dot(*pts[0], col)
    for a, b in zip(pts, pts[1:]):
        segment(a,b,col)


def shape(col, data, edge=None):
    pts = coords(data)
    pairs = list(zip(pts, pts[1:]+pts[:1]))
    for y in range(min(p[1] for p in pts), max(p[1] for p in pts)+1):
        Y = y + .5
        xs = sorted(x1+(Y-y1)*(x2-x1)/(y2-y1)
                    for (x1,y1),(x2,y2) in pairs if min(y1,y2)<=Y<max(y1,y2))
        for x1,x2 in zip(xs[::2],xs[1::2]):
            for x in range(int(x1+.5),int(x2+.5)):
                dot(x,y,col)
    for a,b in pairs:
        segment(a,b,edge or col)


# Sapatos sob a barra em A: folga transparente entre as duas solas.
shape('a','19,54 28,54 28,59 26,61 17,61 16,59 18,57','i')
shape('a','32,55 39,54 41,57 44,59 44,61 34,61 32,59','i')
line('l','18,59 20,58 25,58')
line('l','36,58 39,58 41,59')
# Sobretúnica de viagem e dois panos de lã. Pregas convergem no cinto.
shape('w','23,26 36,26 41,31 39,40 40,47 43,54 45,57 38,58 33,58 29,57 24,59 16,58 14,56 18,48 20,41 18,33','i')
shape('v','21,40 28,39 27,48 23,55 17,56')
shape('r','22,42 25,42 23,49 20,54 18,54')
shape('r','28,39 34,41 36,49 37,55 31,55 27,53')
shape('v','32,43 34,43 36,55 34,54')
shape('v','37,43 40,50 42,55 39,55')
line('g','17,56 21,57 24,56')
line('l','28,55 32,56 37,57')
line('g','39,56 43,55')
line('m','22,45 21,48')
shape('b','28,39 31,39 31,47 28,54 25,55 27,47','s')
line('c','29,43 29,47 27,52')
# Camiseta e pala mineral, com broche e debrum de latão.
shape('v','23,24 35,24 38,30 35,37 24,38 20,30','i')
shape('b','23,24 27,25 30,31 33,26 37,25 40,28 36,32 32,33 31,36 26,33 21,32 18,28','s')
line('c','20,28 23,26 26,27 29,31')
line('j','22,27 24,26')
line('g','31,32 33,32')
line('y','32,31')
# Mangas erguidas ao encontro do livro. Formas escalonadas, não luvas de combate.
shape('v','19,27 22,28 23,33 20,36 22,39 20,43 16,43 13,41 12,37 14,32 15,29','i')
shape('r','16,30 19,29 20,31 18,35 15,37 14,36')
line('m','16,31 18,30')
shape('v','39,27 43,28 46,32 47,38 46,42 42,44 38,41 37,38 40,35 38,32','i')
shape('r','42,29 44,31 45,35 43,34 41,31')
line('m','45,32 46,36')
# Cou e cabelo grisalho, com trança lateral lançada sobre a gola.
shape('h','26,21 34,21 34,25 31,28 28,27 26,25','i')
shape('k','28,23 32,22 32,25 30,26 28,25')
shape('o','21,11 30,8 37,11 39,16 38,21 36,24 37,26 35,28 36,30 33,32 32,29 33,26 32,23 24,23 21,21 20,17','i')
line('e','36,17 37,18 36,21 34,23')
line('t','35,24 35,25')
line('e','34,27 35,28')
line('g','33,29 35,30')
# Face central. Dois olhos voltados ao observador, sem nariz de perfil.
shape('k','23,13 26,11 33,11 36,14 36,18 35,21 32,24 28,24 25,22 23,19 22,16','h')
shape('u','24,14 27,12 32,12 34,14 33,18 32,20 29,20 28,22 26,21 25,19')
line('n','25,15 27,14')
line('f','35,15 35,19 33,21')
line('o','24,16 25,15 27,15')
line('o','31,15 33,15 34,16')
line('x','25,17 27,17')
line('x','31,17 33,17')
line('i','26,17')
line('i','32,17')
line('n','29,17 29,19')
line('f','30,18 30,20 29,20')
line('h','28,22 31,22')
line('n','29,23 31,23')
# Boina assimétrica de lã de vinho, viés mineral, pena curta de garça presa à esquerda.
shape('v','19,10 20,7 24,5 30,4 34,5 38,8 37,11 34,13 24,14 20,13 18,12','i')
shape('r','21,9 23,7 28,5 32,5 34,7 29,7 25,9')
line('m','23,7 27,5 30,5')
line('w','29,9 33,8 36,9')
shape('b','21,12 26,11 33,10 36,10 36,12 31,12 24,14 21,14','s')
line('c','23,12 26,11 31,11')
line('y','22,11 21,10')
shape('e','20,10 17,8 16,4 16,2 19,3 21,6 21,9','o')
line('z','17,3 18,5 19,6')
line('t','18,6 20,8')
# Livro com lombada, duas espessuras de folhas, cantoneiras e fitilho.
shape('a','16,34 22,33 29,35 31,35 39,32 43,33 44,41 37,42 31,45 28,44 21,43 16,41','i')
shape('q','17,34 24,34 29,36 30,37 37,34 42,33 42,40 35,41 30,43 24,42 17,40')
shape('p','17,33 22,33 28,35 29,36 29,41 25,39 18,39')
shape('x','31,36 37,33 41,33 41,38 37,38 31,41')
line('q','18,34 23,34 26,35')
line('l','19,36 21,36')
line('q','24,37 27,38')
line('l','34,36 35,35 38,35')
line('q','34,38 37,37 39,37')
line('v','32,42 32,45 33,46')
line('g','17,40 18,40')
line('y','41,40 42,40')
# Dedos fecham na extremidade inferior das capas; as palmas não tampam as páginas.
shape('b','14,38 16,37 18,39 18,41 16,42 14,41','s')
shape('k','16,38 17,37 19,38 19,40 18,41 16,40','h')
line('u','16,38 17,38')
line('n','18,39')
shape('b','44,37 46,38 46,41 44,42 42,41 42,39','s')
shape('k','41,38 43,37 45,38 45,40 43,41 41,40','h')
line('n','42,38 43,38')
line('u','43,40 44,39')


def chunk(tag, data):
    return struct.pack('!I',len(data)) + tag + data + struct.pack('!I',zlib.crc32(tag+data))


if __name__ == '__main__':
    target = Path(__file__).resolve().parents[4] / 'apps/web/src/assets/capital-v2/recipe-vendor.png'
    ihdr = struct.pack('!2I5B', W,H,8,6,0,0,0)
    target.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',ihdr)+chunk(b'IDAT',zlib.compress(
        b''.join(b'\0'+row for row in pix),9))+chunk(b'IEND',b''))
