from PIL import Image
from view import COMBAT, sheet
C = COMBAT
ids = ["forest-bear","giant-spider","veiled-weaver","bandit-lurker","outlaw-captain","wandering-wisp","bone-warden","grieving-banshee","hollow-oak-guardian"]
ref = [Image.open(C+"creatures-v2/motion/wild-wolf.png").convert("RGBA").crop((20,0,100,65)), Image.open(C+"creatures-v2/wild-boar.png").convert("RGBA"), Image.open(C.replace("combat/","characters/hero-game/")+"warrior.png").convert("RGBA")]
imgs = [Image.open(C+"creatures-v2/"+i+".png").convert("RGBA") for i in ids]
sheet(ref+imgs[:5], 4, "plate-4x-a.png", cols=8)
sheet(ref+imgs[5:], 4, "plate-4x-b.png", cols=8)
sheet(ref+imgs, 1, "plate-1x.png", cols=12, bg=(88,122,66))
bgs = {"eldoria-outskirts":["forest-bear","giant-spider","veiled-weaver"],"whispering-thicket":["bandit-lurker","outlaw-captain","wandering-wisp"],
       "mist-hollow":["wandering-wisp","bone-warden","grieving-banshee"],"hollow-oak-clearing":["hollow-oak-guardian"]}
warrior = ref[2]
comps=[]
for loc, mons in bgs.items():
    bg = Image.open(C+"battlefield-"+loc+".png").convert("RGBA")
    # herois a esquerda (3 em coluna) e monstros a direita
    for k,(x,y) in enumerate(((225,178),(194,207),(194,151))):
        bg.alpha_composite(warrior, (x-18, y-56))
    for k,m in enumerate(mons):
        im = Image.open(C+"creatures-v2/"+m+".png").convert("RGBA")
        x,y = (287, (178,207,151)[k]) if len(mons)>1 else (300,185)
        if len(mons)>1:
            x = (287, 318, 318)[k]
        bg.alpha_composite(im, (x-im.width//2, y-im.height))
    comps.append(bg)
sh = Image.new("RGBA",(1024,576))
for i,c in enumerate(comps): sh.paste(c,((i%2)*512,(i//2)*288))
sh.save("plate-scenes.png")
raw = Image.new("RGB",(1024,576))
for i,l in enumerate(bgs): raw.paste(Image.open(C+"battlefield-"+l+".png"),((i%2)*512,(i//2)*288))
raw.save("plate-bgs.png")
