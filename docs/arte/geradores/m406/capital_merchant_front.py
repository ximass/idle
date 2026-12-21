"""Mercador de Eldoria. Desenho nativo frontal em grade, sem base de combate.

Execute com python3; grava somente o sprite da Capital. Argola: (47, 34).
"""
from pathlib import Path
import zlib
import struct

W, H = 60, 64
PAL = {
    '.': '00000000', 'k': '1e2022', 't': '322a2a', 'u': '524036',
    'v': '805d40', 'w': 'b18652', 'x': 'e0b96e', 'g': '28352d',
    'h': '404c35', 'i': '5d6948', 'j': '84905d', 'l': 'a6ad74',
    'a': '663f32', 'b': '995e41', 'c': 'be8057', 'd': 'd99d6e',
    'e': 'ebbb87', 'f': 'f4d6a5', 'm': '5f442e', 'n': '916737',
    'o': 'bf934c', 'p': 'e3b761', 'q': 'f2d794', 'r': '4f3034',
    's': '805044', 'y': 'b67754', 'z': 'b29e80',
}
grid = [['.'] * W for _ in range(H)]


def coords(s):
    return [tuple(map(int, p.split(','))) for p in s.split()]


def path(c, ps):
    for (x, y), (xx, yy) in zip(ps, ps[1:]):
        dx, dy = abs(xx-x), -abs(yy-y)
        sx, sy = (1 if x < xx else -1), (1 if y < yy else -1)
        err = dx + dy
        while True:
            grid[y][x] = c
            if (x,y) == (xx,yy):
                break
            e2 = 2*err
            if e2 >= dy:
                err += dy
                x += sx
            if e2 <= dx:
                err += dx
                y += sy


def line(c, s):
    path(c, coords(s))


def shape(c, s):
    ps = coords(s)
    edges = list(zip(ps, ps[1:] + ps[:1]))
    for y in range(min(p[1] for p in ps), max(p[1] for p in ps) + 1):
        cuts = sorted(a + (y+.5-b)*(d-a)/(e-b) for (a,b),(d,e) in edges
                      if min(b,e) <= y+.5 < max(b,e))
        for x in range(W):
            if any(l <= x+.5 < r for l,r in zip(cuts[::2],cuts[1::2])):
                grid[y][x] = c
    path(c, ps + ps[:1])


def stamp(x, y, s):
    for j, row in enumerate(s.strip().splitlines()):
        for i, c in enumerate(row.strip()):
            if c != '.':
                grid[y+j][x+i] = c


# Botas baixas com vira grossa; o apoio dos pés fica na linha 62.
shape('k','19,47 35,47 38,58 41,59 42,62 32,62 29,57 26,57 24,62 13,62 14,59 18,57')
shape('u','19,52 26,51 24,57 19,59 16,59 20,56')
shape('u','30,52 35,51 36,56 40,60 34,60 31,57')
line('v','16,60 20,59 22,59')
line('v','34,58 36,59 39,60')
line('t','16,61 23,61')
# Lã escura: sobretudo pesado sem capuz; barra aberta e forro vinho.
shape('k','22,23 32,23 39,26 42,30 43,35 39,39 37,39 39,48 40,54 36,55 32,54 28,52 25,55 19,56 13,54 15,43 16,39 13,40 9,38 10,30 13,27')
shape('g','20,26 33,25 39,28 41,34 37,36 36,42 39,53 35,54 28,50 23,54 15,53 18,39 13,38 10,37 11,32 14,28')
shape('h','19,27 27,26 26,34 24,41 23,51 18,54 15,52 18,38 11,37 13,30')
shape('i','17,28 23,26 22,30 17,34 15,38 11,36 13,31')
shape('j','15,29 19,27 21,27 18,30 14,32')
shape('h','30,28 36,27 39,30 40,33 36,34 34,39 36,47 37,52 33,52 30,46')
shape('i','30,27 35,27 38,29 37,31 33,32 31,38 30,36')
line('j','33,28 36,28 37,29')
shape('r','25,27 30,27 32,34 30,41 33,52 27,49 24,52 23,42')
shape('s','26,29 28,30 30,36 29,40 25,40 25,35')
shape('n','23,25 31,24 33,27 30,31 27,33 24,28')
shape('o','23,25 30,25 32,26 28,29 25,28')
line('p','24,26 27,27 30,26')
line('o','23,29 24,32 23,37')
line('j','18,42 17,47 16,50')
line('i','21,45 20,50 18,52')
line('g','34,39 33,46 35,51')
line('n','16,52 19,53 22,52')
line('n','32,51 36,53 38,52')
# Correia cruzada, cinto com fivela e bolsa de couro à frente.
line('t','20,28 22,31 30,38 34,40')
line('v','20,28 24,32 31,37 34,38')
line('w','20,28 23,31')
shape('t','18,38 24,39 34,37 35,40 26,42 18,41')
line('v','19,38 25,39 33,38')
stamp(25,38,'''
    owwo
    wttn
    onno
''')
# Bolsa de fole, com fecho e baixo bem arredondado.
stamp(30,40,'''
    ..tvt..
    .nwnnn.
    ..ttt..
    .uvvvu.
    uvwwvvu
    uvwwvuu
    uuvvuuu
    .uuuuu.
    ..ttt..
''')
# Antebraço à esquerda repousa na fivela, cotovelo atravessa o contorno.
shape('g','10,34 13,33 15,35 18,36 20,36 21,39 18,41 13,40 10,39')
shape('i','11,34 14,35 17,37 16,39 12,38')
line('j','11,35 13,36 15,36')
stamp(16,36,'''
    .vnbbc.
    uvnbddc
    .vmbddc
    ..uabb.
''')
# Mão da balança na altura do peito; mangas possuem virola de latão.
shape('g','35,29 39,29 41,32 43,32 44,29 47,30 46,35 41,38 37,36 35,34')
shape('i','36,30 38,30 41,33 44,33 44,35 40,36 37,34')
line('j','37,30 39,32 41,33')
line('o','43,32 44,34 45,34')
# Rosto de frente, pupilas de ambos os lados de uma ponte nasal iluminada.
stamp(19,11,'''
    ....ttttttttt....
    ..ttuuuuuuvuut...
    .tuuccdddeccuut..
    .tucdeeeeeddcut..
    .tucdeeddddedut..
    .tuvvuvccuvvvut..
    abcedfeccedfcba..
    accdbkddcckbcca..
    .bbccddedccbbb...
    ..bcdddeebccab...
    ..uvvcbdcbvvau...
    ..uvwwvuvwwvuu...
    ...uvuvwwvuut....
    ....ucbbbbcu.....
    .....uuvvuu......
''')
# Boné de pano mole: coroa larga, caída para a esquerda, e fita de ocre.
shape('k','16,12 16,9 18,7 22,6 25,5 31,5 34,7 35,10 37,12 36,15 32,15 31,14 22,14 20,15 18,14')
shape('h','17,10 20,8 24,7 27,6 31,6 33,8 33,11 29,12 21,13 17,12')
shape('i','17,10 21,8 25,7 30,6 31,7 27,8 24,11 19,12 17,11')
line('j','19,9 22,8 25,8')
line('h','23,11 27,9 29,9')
shape('m','19,12 24,11 33,10 35,11 36,13 30,13 23,14 20,14')
line('o','20,12 25,11 31,11 34,11')
line('w','22,13 26,12 29,12')
stamp(31,10,'''
    .op.
    npqo
    .nn.
''')
# Balança pequena de dois pratos: pivô (47,34); pratos à altura da cintura.
line('t','47,31 47,36')
line('u','39,36 54,36')
line('o','40,35 53,35')
line('q','40,35 45,35')
stamp(45,29,'''
    .aba.
    becbc
    .ddbc
    ..ba.
    ..n..
    ..q..
''')
for cx, y in ((40,36),(53,36)):
    line('n',f'{cx},{y} {cx-3},{y+6}')
    line('w',f'{cx},{y} {cx+3},{y+6}')
    stamp(cx-3,y+6,'''
        xppooww
        .oonnv.
        ..vmu..
    ''')


def chunk(tag, data):
    return (struct.pack('>I', len(data)) + tag + data
            + struct.pack('>I', zlib.crc32(tag + data)))


def png():
    palette = {k: bytes.fromhex(v if len(v) == 8 else v + 'ff') for k, v in PAL.items()}
    raw = b''.join(b'\0' + b''.join(palette[c] for c in row) for row in grid)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>2I5B', W,H,8,6,0,0,0))
            + chunk(b'IDAT', zlib.compress(raw,9)) + chunk(b'IEND',b''))


if __name__ == '__main__':
    out = Path(__file__).resolve().parents[4] / 'apps/web/src/assets/capital-v2/merchant.png'
    out.write_bytes(png())
