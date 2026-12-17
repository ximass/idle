import sys, importlib
from PIL import Image
import os
# Pasta dos assets de combate, relativa a este arquivo (docs/arte/geradores/m406 -> apps/web/src/assets/combat).
COMBAT=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "..", "apps", "web", "src", "assets", "combat") + os.sep
SOURCES=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "fontes") + os.sep
def sheet(imgs, scale, out, bg=(88,122,66), cols=None, gap=6):
    cols = cols or len(imgs)
    rows=[imgs[i:i+cols] for i in range(0,len(imgs),cols)]
    W=max(sum(i.width*scale+gap for i in r) for r in rows)+gap
    H=sum(max(i.height*scale for i in r)+gap for r in rows)+gap
    s=Image.new("RGBA",(W,H),bg+(255,))
    y=gap
    for r in rows:
        x=gap; rh=max(i.height*scale for i in r)
        for i in r:
            s.alpha_composite(i.resize((i.width*scale,i.height*scale),Image.NEAREST),(x,y+rh-i.height*scale)); x+=i.width*scale+gap
        y+=rh+gap
    s.save(out)
