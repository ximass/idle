"""Ferreiro da Capital, desenhado de frente (grade nativa; só biblioteca padrão)."""
from pathlib import Path
import struct
import zlib

W, H = 60, 64
ROOT = Path(__file__).resolve().parents[4]
OUTPUT = ROOT / "apps/web/src/assets/capital-v2/smith.png"
# Rampas de carvão, couro curtido, ferro azulado e pele aquecida pela forja.
PALETTE = {
    "ink":"231c23", "deep":"31282b", "shade":"403237", "ash":"50444a",
    "slate":"60585b", "grey":"827877", "silver":"b5a79a", "shine":"e4c6a0",
    "leather":"64483b", "tan":"946446", "ochre":"bd8553", "gold":"dca468",
    "boot":"45332f", "fold":"56413b", "coal":"413637", "apron":"58453d",
    "warm":"725341", "rust":"874b35", "skinshade":"a35f40", "skin":"c8875b",
    "light":"e7aa72", "ember":"f2c28d", "hair":"49342f", "beard":"694839",
    "strand":"8c6652", "steel":"556473", "blue":"82919a", "frost":"c1c1b1",
    "cloth":"66615b", "linen":"9e8a72", "ivory":"c8af8d"
}

def smith():
    grid = [bytearray(W * 4) for _ in range(H)]
    inks = {k: bytes.fromhex(v + "ff") for k, v in PALETTE.items()}

    def dot(c, x, y):
        grid[y][x*4:x*4+4] = inks[c]

    def line(c, a, b):
        x, y = a; tx, ty = b
        dx, dy = abs(tx-x), -abs(ty-y)
        sx, sy = (1 if x<tx else -1), (1 if y<ty else -1)
        err = dx + dy
        while True:
            dot(c, x, y)
            if (x, y) == (tx, ty): break
            e = 2 * err
            if e >= dy: err += dy; x += sx
            if e <= dx: err += dx; y += sy

    def poly(c, *vertices):
        edges = list(zip(vertices, vertices[1:] + vertices[:1]))
        for y in range(min(p[1] for p in vertices), max(p[1] for p in vertices)+1):
            crossings = sorted(a[0] + (y-a[1])*(b[0]-a[0])/(b[1]-a[1])
                               for a,b in edges if (a[1]>y)!=(b[1]>y))
            for left, right in zip(crossings[::2],crossings[1::2]):
                for x in range(int(left)+1,int(right)+1): dot(c,x,y)
        for a,b in edges: line(c,a,b)

    # Pernas separadas e botinas de sola reforçada.
    poly("ink",(19,43),(38,43),(41,49),(41,55),(44,58),(44,60),(34,60),(32,57),(31,50),(29,50),(28,57),(25,60),(15,60),(15,57),(19,54))
    poly("shade",(20,46),(28,46),(27,52),(24,56),(20,55))
    poly("ash",(20,47),(26,47),(25,50),(20,51))
    poly("shade",(33,46),(38,46),(40,51),(39,55),(34,55))
    poly("ash",(34,48),(37,48),(39,51),(35,52))
    poly("boot",(19,52),(26,52),(25,57),(22,59),(16,59),(16,57),(19,56))
    poly("leather",(20,53),(25,53),(24,55),(20,55))
    poly("tan",(17,57),(22,56),(23,57),(20,58),(16,58))
    poly("boot",(33,53),(40,52),(40,55),(43,58),(42,59),(34,59))
    line("leather",(34,54),(39,53)); line("tan",(35,57),(39,57))
    line("ash",(16,60),(23,60)); line("shade",(35,60),(42,60))

    # Camisa de linho pesada, cotovelos nus e ombros desiguais.
    poly("ink",(24,20),(37,20),(42,23),(45,27),(45,32),(47,35),(46,40),(42,43),(38,42),(37,37),(22,37),(19,41),(15,41),(11,37),(11,31),(15,29),(16,24),(20,22))
    poly("cloth",(22,22),(27,21),(27,30),(22,36),(16,34),(16,29),(17,25))
    poly("linen",(21,23),(25,23),(22,27),(20,31),(16,30),(18,26))
    line("ivory",(18,25),(20,24)); line("slate",(18,29),(20,28))
    poly("ash",(35,22),(39,22),(43,26),(44,30),(41,34),(36,32))
    poly("cloth",(36,23),(39,23),(42,27),(40,29),(38,28))
    poly("linen",(37,23),(39,24),(40,26),(38,25))
    poly("shade",(16,29),(21,30),(21,33),(18,35),(14,32))
    line("linen",(15,30),(19,32)); line("ivory",(15,30),(17,31))
    poly("shade",(39,29),(44,28),(45,30),(43,33),(39,34),(38,32))
    line("linen",(40,31),(44,29))
    # Antebraço da mão livre e manopla que segura uma tenaz junto ao cinto.
    poly("skinshade",(40,33),(43,32),(45,32),(46,35),(45,38),(42,40),(39,38))
    poly("skin",(40,33),(43,32),(44,34),(43,36),(40,36))
    line("light",(40,33),(42,32)); line("rust",(44,36),(43,37))
    poly("boot",(41,37),(45,36),(45,38),(42,41),(40,40))
    line("tan",(41,38),(44,37))

    # Avental de couro escuro: alças, placa curta com rebites, bolsa e fenda.
    poly("ink",(23,22),(26,22),(29,26),(33,26),(36,22),(38,23),(37,29),(39,33),(38,39),(40,49),(37,53),(32,53),(30,50),(28,53),(21,52),(19,49),(21,41),(20,35),(22,29))
    poly("leather",(23,23),(25,23),(28,27),(26,30),(23,28))
    line("ochre",(23,23),(25,26))
    poly("boot",(35,23),(37,23),(35,30),(32,30)); line("tan",(36,24),(34,28))
    poly("apron",(25,28),(34,28),(37,31),(37,38),(34,41),(22,40),(22,34))
    poly("warm",(25,29),(31,29),(28,32),(27,36),(23,37),(23,33))
    poly("coal",(32,30),(35,29),(36,32),(36,36),(33,37),(31,35))
    line("tan",(24,30),(28,30)); dot("gold",24,30); dot("ochre",35,30)
    poly("apron",(23,40),(36,40),(38,49),(36,51),(32,51),(30,47),(27,51),(22,50),(21,48))
    poly("warm",(23,41),(27,41),(26,47),(23,49),(22,48))
    poly("coal",(33,42),(35,42),(37,49),(34,51),(32,47))
    line("leather",(25,50),(27,47)); line("leather",(32,48),(34,50))
    poly("deep",(21,37),(36,37),(38,36),(38,40),(33,41),(22,40))
    line("leather",(22,38),(36,38))
    poly("ochre",(27,37),(31,37),(31,40),(27,40))
    line("boot",(28,38),(30,38)); dot("gold",27,37)
    poly("boot",(22,40),(25,40),(25,44),(23,46),(21,44))
    line("tan",(22,41),(24,41)); dot("ochre",23,42)
    # Tenaz fechada, dois cabos convergindo num pivô de ferro.
    line("ink",(42,38),(38,51)); line("steel",(43,38),(39,49))
    line("ink",(45,39),(39,51)); line("slate",(44,40),(40,49))
    dot("silver",39,48); line("steel",(39,49),(40,52))

    # Pescoço e cabeça vistos de frente: têmporas grisalhas, testa descoberta,
    # olhos sob sobrancelhas espessas e barba bipartida com aço no queixo.
    poly("boot",(27,18),(35,18),(36,24),(33,27),(29,27),(26,24))
    poly("skinshade",(28,19),(34,19),(34,24),(31,26),(28,24))
    poly("ink",(23,8),(26,5),(32,4),(36,5),(39,8),(39,12),(40,13),(40,16),(38,18),(37,21),(34,24),(31,25),(28,24),(25,23),(24,20),(22,18),(21,14),(22,12))
    poly("hair",(24,9),(26,6),(31,5),(35,6),(37,7),(38,10),(37,15),(24,15))
    poly("strand",(25,8),(27,6),(31,5),(33,6),(29,7),(27,9))
    line("grey",(26,7),(29,6))
    poly("skinshade",(25,10),(28,8),(34,8),(37,10),(37,15),(35,20),(31,21),(26,18),(24,15))
    poly("skin",(25,10),(28,8),(33,8),(35,10),(35,14),(32,18),(28,18),(25,15))
    poly("light",(26,10),(29,8),(32,8),(33,9),(31,10),(27,11))
    line("beard",(25,12),(28,11)); line("hair",(33,11),(36,12))
    line("ivory",(26,13),(28,13)); dot("ink",28,13)
    line("linen",(33,13),(35,13)); dot("ink",33,13)
    line("skinshade",(30,12),(30,15)); dot("light",31,15); dot("skinshade",32,16)
    line("rust",(24,15),(25,16)); dot("skin",23,15); dot("skinshade",38,15)
    poly("hair",(24,16),(26,17),(28,17),(30,16),(32,16),(35,17),(37,15),(37,19),(35,22),(32,24),(30,23),(28,24),(25,22))
    poly("beard",(25,17),(27,18),(29,18),(27,20),(28,22),(25,21))
    poly("strand",(28,17),(30,16),(31,17),(30,18),(27,19))
    poly("beard",(31,17),(33,16),(35,17),(36,19),(34,19))
    line("ink",(29,19),(33,19)); line("strand",(29,21),(31,22)); dot("grey",29,21)
    line("beard",(34,20),(32,23)); dot("slate",24,14); dot("grey",24,12)

    # Braço com o malho voltado à forja (esquerda da imagem). Origem (0,0) no topo.
    poly("rust",(15,32),(19,33),(19,36),(17,39),(14,39),(11,36),(10,32),(11,29),(14,29))
    poly("skinshade",(12,30),(15,31),(17,33),(17,36),(15,37),(12,35),(11,32))
    poly("skin",(12,30),(14,31),(15,34),(13,34),(11,32))
    line("light",(12,30),(14,32))
    # Malho de face quadrada, pena curta inclinada e olho no topo; cabo de freixo.
    line("ink",(11,20),(16,39)); line("ink",(12,20),(17,39))
    line("tan",(12,20),(16,38)); line("ochre",(12,21),(14,28))
    poly("ink",(4,20),(5,16),(9,15),(11,16),(15,15),(18,15),(18,18),(15,20),(13,20),(10,22),(7,23),(4,23))
    poly("steel",(5,20),(6,17),(9,16),(12,17),(15,16),(17,16),(17,18),(12,20),(8,22),(5,22))
    poly("blue",(6,17),(9,16),(12,17),(15,16),(17,16),(16,17),(9,19),(6,20))
    line("frost",(6,17),(9,16)); line("silver",(13,17),(16,16))
    line("ash",(6,22),(10,20)); dot("shine",5,20)
    # Polegar sobre o cabo: o malho fica realmente dentro da mão.
    poly("boot",(10,29),(13,28),(16,29),(16,32),(14,34),(11,33),(10,32))
    poly("leather",(11,30),(13,29),(15,30),(15,32),(13,33),(11,32))
    line("ochre",(11,30),(13,29)); line("tan",(12,32),(14,31))
    return grid


def encode(rows):
    def chunk(label, payload):
        return struct.pack(">I",len(payload))+label+payload+struct.pack(">I",zlib.crc32(label+payload))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR",struct.pack(">IIBBBBB",W,H,8,6,0,0,0))
            + chunk(b"IDAT",zlib.compress(b"".join(b"\0"+row for row in rows),9)) + chunk(b"IEND",b""))


if __name__ == "__main__":
    OUTPUT.write_bytes(encode(smith()))
