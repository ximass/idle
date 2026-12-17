"""Gera os 9 sprites de monstro em docs/arte/fontes/combat/<id>.png."""
import sys
sys.path.insert(0, __file__.rsplit("/", 1)[0])
import beasts, humans, spirits, guardian
from view import SOURCES

SPRITES = {
    "forest-bear": beasts.bear, "giant-spider": beasts.spider, "bandit-lurker": humans.bandit,
    "wandering-wisp": spirits.wisp, "bone-warden": humans.warden, "veiled-weaver": beasts.weaver,
    "outlaw-captain": humans.captain, "grieving-banshee": spirits.banshee, "hollow-oak-guardian": guardian.guardian,
}
if __name__ == "__main__":
    for id, fn in SPRITES.items():
        im = fn()
        im.save(SOURCES + "combat/" + id + ".png", optimize=True)
        print(id, im.size)
