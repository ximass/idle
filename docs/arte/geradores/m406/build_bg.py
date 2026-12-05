import sys
sys.path.insert(0, __file__.rsplit("/", 1)[0])
import scenes
from view import COMBAT
NAMES = {"orla": "eldoria-outskirts", "matagal": "whispering-thicket", "vale": "mist-hollow", "clareira": "hollow-oak-clearing"}
n = sys.argv[1]
im = getattr(scenes, n)()
im.save(COMBAT + "battlefield-" + NAMES[n] + ".png", optimize=True)
print(n, im.size)
