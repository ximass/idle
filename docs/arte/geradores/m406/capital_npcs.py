"""Deriva os NPCs da Capital das bases em uso no jogo, no mesmo tamanho lógico."""
from pathlib import Path

from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[4] / "apps/web/src/assets"


def recolor(image, ramp, applies):
    """Preserva o detalhe de cada pixel ao remapear o material por luminosidade."""
    pixels = image.load()
    for y in range(image.height):
        for x in range(image.width):
            r, g, b, a = pixels[x, y]
            if not a or not applies(x, y, r, g, b):
                continue
            light = min((r * .3 + g * .58 + b * .12) / 226 * (len(ramp) - 1), len(ramp) - 1)
            low = int(light)
            high = min(low + 1, len(ramp) - 1)
            fraction = light - low
            pixels[x, y] = (*[round(m + (n - m) * fraction) for m, n in zip(ramp[low], ramp[high])], a)


def base(source):
    sprite = Image.open(ASSETS / "characters" / f"{source}.png").convert("RGBA")
    canvas = Image.new("RGBA", (60, 64))
    canvas.alpha_composite(sprite, (6, 7))
    return canvas


def blacksmith():
    sprite = base("warrior")
    leather = [(20, 14, 13), (48, 32, 24), (76, 54, 40), (118, 87, 59), (153, 118, 81)]
    recolor(sprite, leather, lambda x, y, r, g, b: y >= 15 and r - b <= 42 and (x < 26 or y > 33))
    # Avental usado, com brilho só na costura e nas dobras.
    draw = ImageDraw.Draw(sprite)
    draw.polygon([(26, 27), (31, 28), (34, 34), (32, 41), (35, 53), (32, 56), (24, 55), (22, 51), (25, 39), (24, 33)], fill="#291a16")
    draw.polygon([(26, 28), (30, 29), (32, 34), (30, 42), (33, 52), (31, 54), (25, 53), (24, 51), (26, 40), (25, 34)], fill="#624330")
    draw.polygon([(26, 29), (28, 30), (27, 36), (28, 40), (26, 52), (24, 51), (26, 40), (25, 34)], fill="#8f6744")
    draw.line([(31, 36), (30, 42), (32, 51)], fill="#483023")
    draw.line([(27, 43), (27, 47), (29, 48), (30, 43)], fill="#a37a52")
    draw.line([(26, 37), (30, 38)], fill="#3d2a20")
    for x, y in [(26, 34), (28, 41), (25, 51), (29, 52)]:
        draw.point((x, y), fill="#aa805b")
    # Martelo de forja, não uma arma. A mão original fica por cima do cabo.
    hand = sprite.crop((44, 25, 48, 30))
    draw.line([(44, 31), (49, 13)], fill="#221712", width=4)
    draw.line([(44, 30), (49, 13)], fill="#8b6239", width=2)
    draw.polygon([(43, 12), (45, 8), (51, 8), (56, 11), (56, 16), (51, 18), (43, 15)], fill="#171719")
    draw.polygon([(44, 12), (46, 9), (51, 9), (55, 11), (51, 13)], fill="#8e8271")
    draw.polygon([(44, 13), (51, 14), (51, 17), (44, 15)], fill="#4a4748")
    draw.polygon([(52, 13), (55, 12), (55, 15), (52, 16)], fill="#666666")
    draw.line([(46, 10), (50, 10)], fill="#c9af89")
    sprite.alpha_composite(hand, (44, 25))
    return sprite


def merchant():
    sprite = base("archer")
    cloth = [(14, 23, 20), (30, 48, 39), (52, 75, 57), (80, 100, 73), (130, 140, 94)]
    recolor(sprite, cloth, lambda x, y, r, g, b: y > 15 and g > r * .91 and g > b * 1.18)
    draw = ImageDraw.Draw(sprite)
    # Bolsa presa à cintura e uma balança pequena pela argola.
    draw.polygon([(26, 35), (29, 34), (33, 35), (34, 40), (31, 43), (26, 42), (24, 39)], fill="#302018")
    draw.polygon([(26, 36), (30, 35), (32, 36), (33, 40), (31, 42), (27, 41), (25, 39)], fill="#8b6339")
    draw.line([(25, 38), (28, 36), (30, 36)], fill="#c1965c")
    draw.line([(26, 40), (31, 41)], fill="#604529")
    draw.point((28, 38), fill="#d7b16d")
    draw.line([(45, 28), (45, 41)], fill="#ae8b4c", width=2)
    draw.line([(38, 34), (51, 34)], fill="#5e4a2c", width=2)
    draw.line([(39, 34), (50, 34)], fill="#dfb76f")
    for cx in (39, 50):
        draw.line([(cx, 34), (cx - 3, 41), (cx + 3, 41), (cx, 34)], fill="#745a39")
        draw.line([(cx - 3, 41), (cx + 3, 41)], fill="#d4ae6d")
        draw.line([(cx - 2, 42), (cx + 2, 42)], fill="#89663a")
    for y in (26, 27):
        draw.line([(44, y), (46, y)], fill="#a67553")
    return sprite


def recipe_vendor():
    sprite = base("cleric")
    cloth = [(19, 17, 24), (37, 33, 47), (55, 49, 69), (79, 73, 99), (132, 119, 147)]
    recolor(sprite, cloth, lambda x, y, r, g, b: y > 16 and r - g < 55 and r < g * 1.44 and g > b)
    draw = ImageDraw.Draw(sprite)
    # Livro aberto com a lombada escura e dois planos de papel, à altura da mão.
    draw.polygon([(38, 24), (43, 21), (49, 23), (54, 21), (59, 23), (57, 32), (51, 34), (45, 31), (39, 32)], fill="#291c25")
    draw.polygon([(39, 24), (44, 23), (49, 25), (49, 31), (44, 29), (40, 30)], fill="#c6aa7d")
    draw.polygon([(50, 25), (55, 23), (58, 24), (56, 30), (51, 32)], fill="#a98c69")
    draw.line([(40, 24), (44, 23), (48, 25)], fill="#ecd4a9")
    draw.line([(51, 25), (55, 23), (57, 24)], fill="#dac095")
    draw.line([(42, 26), (46, 26)], fill="#7b6250")
    draw.line([(52, 27), (55, 26)], fill="#6f5747")
    draw.line([(42, 28), (46, 28)], fill="#907662")
    draw.line([(52, 29), (54, 28)], fill="#816755")
    draw.line([(44, 31), (47, 31)], fill="#ac7954")
    return sprite


if __name__ == "__main__":
    for name, sprite in [
        ("smith", blacksmith()), ("merchant", merchant()), ("recipe-vendor", recipe_vendor()),
    ]:
        sprite.save(ASSETS / f"capital-{name}.png", optimize=True)
