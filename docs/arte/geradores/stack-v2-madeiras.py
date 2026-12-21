"""Six native 24 px woodcuts. Run with Python 3 (stdlib only)."""
from pathlib import Path
import struct
import zlib

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'apps/web/src/assets/items/stack-v2'
# Each character is one pixel. O = contour; S,B = bark; M,H = flesh;
# L = exposed fiber; D = dark grain. Rows are centered as a block.
SPRITES = {
'pine-log': """
           OOOO
         OOSSBBO
        OSBBHHBBO
       OSBBMBBMSO
      OSBMMBBSBSO
     OSBMMBBSSSO
    OOOOBBSSBSO
   OHLLHOBBBSO
  OHLMMHHOBSO
  OHMDMLHOBSO
  OHMDMHHOSO
   OHMMHOSO
    OHHHOO
     OOO
""",
'pine-plank': """
              OOO
            OOHLHOO
          OOHLHHMHHO
        OOHLHHMMHHSO
      OOHLHHMMHHSOO
    OOHLHHMMHHSOO
  OOHLHHMMHHSOO
 OHLHHMMHHSOO
OLHHMMHHSOO
OHMMHHL SO
 OHHLLHSO
  OMHHOO
   OOO
""".replace('L S','LHS'),
'oak-log': """
            OOOO
          OOBHBSO
        OOBBHBSBSO
     OOOOBHBSBBSBO
    OBBBBBBSBMSBSO
   OBHMMHBSSBBSBSO
  OOMHHHHMOOBBSBSO
 OHLLLHHHHMOBBSBO
OHLMMMLLHHHOBBSO
OHLMHHHMLHHOSBO
OHLMMDHMHHMOSO
OHLMHHHMLHMOSO
 OHLMMLLHHOSO
  OHLLHHHOSO
   OHHHMOOO
    OOOO
""",
'oak-plank': """
            OOOOO
         OOOHHLLHOO
      OOOHHHHHMMLHHO
    OOHHHHMMMDMHHHHSO
  OOHHHMMMDMHHHHHSSO
 OLHMMMMHHHHHLHSSOO
OLHHHMMHHLLHHSOOO
OHHMDMDMHHHSOO
 OHHMDMHHHSO
 OHLHHHHHSSO
  OLLHHSSOO
   OHSOOO
    OO
""",
'ironwood-log': """
          OOO   OOO
         OSHBO OSMBO
         OSBBOOSBMSO
         OSBBBSBBMBO
        OSBSBSBMBBSO
       OSBSBBBMBSOO
      OSBSMBBBSBO
     OSBBMBSDSSBO
    OOOOBMBSBSBO
   OHLHHOMBSBSO
  OHMMHHHOBSBO
  OHLDDMHOSSO
  OHMDMHMOBO
   OHMMLHOO
    OHLHOO
     OOO
""",
'ironwood-plank': """
              OOOO
            OOHMLHOO
          OOHMMDMMHHO
        OOHMMDMMHHSBO
      OOHMMDMMHHSSBO
    OOHMMDMMHHSSBOOO
  OOHMMDMMHHSSBOOHMO
 OHMMDMMHHSSBOOHMSSO
OHLHMMHHSSBOOHMSSBO
 OHMLHSSBOOHMSSBOO
  OHHSSBOHMSSBOO
   OOOOHMSSBOO
     OHMSSBOO
      OOSOO
        O
"""}
PALETTES = {
'pine': ('241c24','51342c','885334','bd8248','dda563','ffdc92','9c643a'),
'oak': ('291e25','53342b','784631','a66640','cd8850','edb36d','80482f'),
'ironwood': ('1e1b26','373440','54454c','77575a','a47c73','dbada0','49333c'),
}

def png(rows):
    def chunk(kind, data):
        return (struct.pack('!I', len(data)) + kind + data +
                struct.pack('!I', zlib.crc32(kind + data)))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', 24,24,8,6,0,0,0))
            + chunk(b'IDAT', zlib.compress(b''.join(b'\0'+row for row in rows),9))
            + chunk(b'IEND', b''))

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, art in SPRITES.items():
        colors = dict(zip('OSBMHLD', PALETTES[name.split('-')[0]]))
        rows = art.strip('\n').splitlines()
        indent = min(len(row)-len(row.lstrip()) for row in rows)
        rows = [row[indent:] for row in rows]
        width = max(map(len, rows))
        assert width <= 22 and len(rows) <= 22
        ox, oy = (24-width)//2, (24-len(rows))//2
        pixels = [bytearray(96) for _ in range(24)]
        for y,row in enumerate(rows,oy):
            for x,key in enumerate(row,ox):
                if key != ' ':
                    pixels[y][4*x:4*x+4] = bytes.fromhex(colors[key]+'ff')
        (OUT/(name+'.png')).write_bytes(png(pixels))

if __name__ == '__main__':
    main()
