#!/usr/bin/env python3
"""Gera o mapa do Covil das Presas: `ground.png`, `props.png` e `apps/web/src/field/maps/fang-den.ts`.

Caverna com quatro salas ligadas por túneis; `route` tem uma âncora por etapa da dungeon (três salas e o chefe).
O piso é a união das salas e dos túneis; rocha, paredão, sombras e obstáculos saem dessa mesma forma.
Só a biblioteca padrão; a semente é fixa. Uso, a partir da raiz:

    python3 docs/arte/geradores/campos/fang_den.py
"""
import math
import random

import ruins_kit as kit
from pixel import Image, hash2, pick, ramp, value_noise

WIDTH, HEIGHT, SEED = 2048, 1024, 20270111

FLOOR = ramp("#1e1c1d #2e2a2a #403b39 #534d48 #69615a #7a7269 #8b8277 #9f9587")
ROCK = ramp("#09080a #110e12 #1b161b #272025 #372d31 #4b3e3d #66554c #86715f")
BONE = ramp("#5f5648 #958a74 #cbc1a7 #eee6d0")
GLOW = ramp("#0e2b2b #15504a #1f8069 #43bb8e #b8f2c6")
FIRE = ramp("#57200c #a3420e #e47c18 #ffbc3c #fff0a4")
STRAW = ramp("#3b2d16 #5c481f #83682b #ab8c3e #cdb05c")
WOOD = ramp("#1a100c #2f1e14 #48301d #65452a #835c38")
DARK = ramp("#08060a")[0]

# Salas, na ordem das etapas: (x, y, rx, ry). A quarta é a do chefe.
ROOMS = ((380, 766, 360, 238), (560, 264, 352, 228), (1282, 268, 352, 228), (1600, 760, 432, 252))
ROUTE = tuple((x, y) for x, y, _, _ in ROOMS)
# Túneis em linha reta entre âncoras consecutivas, inclusive do chefe de volta à entrada.
TUNNELS = tuple((ROUTE[i], ROUTE[(i + 1) % 4], 80) for i in range(4))
FACE = 62

FOOTPRINTS = {
    "stalagmite-a": (17, 9), "stalagmite-b": (21, 11), "stalagmite-c": (13, 7), "boulder-a": (27, 13),
    "boulder-b": (20, 11), "boulder-low": (19, 9), "torch": (8, 5), "brazier": (15, 8),
    "ribcage": (38, 12), "totem": (13, 7), "tusk-rack": (30, 10), "tusk-gate": (86, 16), "tusk-pair": (26, 10),
    "rockwall-wide": (66, 20), "rockwall-small": (44, 16),
}

# Surgimentos: em cada sala, doze bocas de túnel e tocas junto à parede.
SPAWN_ANGLES = (8, 38, 68, 98, 126, 156, 188, 218, 248, 284, 310, 340)


# --- forma do piso -------------------------------------------------------------


def shape_distance(x, y):
    """Distância aproximada (px) até a borda do piso; negativa dentro."""
    best = 1e9
    for cx, cy, rx, ry in ROOMS:
        dx, dy = (x - cx) / rx, (y - cy) / ry
        d = (math.hypot(dx, dy) - 1) * min(rx, ry)
        if d < best:
            best = d
    for (ax, ay), (bx, by), radius in TUNNELS:
        ux, uy = bx - ax, by - ay
        t = max(0.0, min(1.0, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy)))
        d = math.hypot(x - ax - ux * t, y - ay - uy * t) - radius
        if d < best:
            best = d
    return best


def floor_distance(x, y):
    """A forma com a borda irregular: avança quase sempre para fora, para não apertar a luta."""
    wobble = (value_noise(x / 34, y / 28, SEED + 1) - 0.62) * 30 + (value_noise(x / 9, y / 8, SEED + 2) - 0.5) * 8
    return shape_distance(x, y) + wobble


FIELD = []


def build_field():
    for y in range(HEIGHT):
        FIELD.extend(floor_distance(x, y) for x in range(WIDTH))


def on_room(index, angle, scale):
    cx, cy, rx, ry = ROOMS[index]
    a = math.radians(angle)
    return round(cx + math.cos(a) * rx * scale), round(cy + math.sin(a) * ry * scale)


SPAWNS = tuple(on_room(room, angle, 0.8 if abs(math.sin(math.radians(angle))) > 0.9 else 0.74 if angle % 3 else 0.78)
               for room in range(4) for angle in SPAWN_ANGLES)


# --- posicionamento --------------------------------------------------------------


def wall_props():
    """Quadros junto à parede de cada sala: altos ao norte, baixos ao sul, nada na boca dos túneis."""
    out = []
    # (sala, ângulo, quadro). 270 é o norte.
    plan = (
        (0, 200, "stalagmite-b"), (0, 214, "torch"), (0, 228, "boulder-a"), (0, 246, "stalagmite-a"),
        (0, 260, "tusk-pair"), (0, 318, "torch"), (0, 332, "stalagmite-c"), (0, 350, "boulder-b"),
        (0, 160, "boulder-a"), (0, 174, "stalagmite-c"), (0, 130, "boulder-low"), (0, 112, "boulder-b"),
        (0, 84, "boulder-low"), (0, 62, "boulder-low"), (0, 40, "stalagmite-c"),
        (1, 190, "boulder-a"), (1, 204, "stalagmite-a"), (1, 222, "torch"), (1, 240, "stalagmite-b"),
        (1, 254, "boulder-b"), (1, 272, "ribcage"), (1, 292, "stalagmite-c"), (1, 306, "torch"),
        (1, 324, "boulder-a"), (1, 340, "stalagmite-a"), (1, 164, "stalagmite-b"), (1, 146, "boulder-low"),
        (1, 62, "boulder-low"), (1, 40, "boulder-b"), (1, 22, "stalagmite-c"),
        (2, 196, "stalagmite-c"), (2, 214, "boulder-b"), (2, 230, "torch"), (2, 248, "totem"),
        (2, 264, "stalagmite-b"), (2, 282, "boulder-a"), (2, 300, "torch"), (2, 318, "stalagmite-a"),
        (2, 334, "boulder-b"), (2, 350, "stalagmite-b"), (2, 20, "boulder-a"),
        (2, 116, "boulder-low"), (2, 134, "boulder-b"),
        (3, 192, "stalagmite-b"), (3, 206, "boulder-a"), (3, 224, "brazier"), (3, 242, "totem"),
        (3, 270, "tusk-gate"), (3, 298, "totem"), (3, 316, "brazier"), (3, 334, "tusk-rack"),
        (3, 348, "stalagmite-a"), (3, 6, "boulder-a"), (3, 24, "stalagmite-c"), (3, 44, "boulder-low"),
        (3, 66, "boulder-b"), (3, 92, "boulder-low"), (3, 116, "boulder-low"), (3, 138, "stalagmite-c"),
    )
    rng = random.Random(SEED + 3)
    for room, angle, frame in plan:
        rx, ry = FOOTPRINTS[frame]
        scale = 1.0
        x, y = on_room(room, angle, scale)
        # Empurra para a rocha até a base sólida ficar encostada na borda, sem avançar no piso.
        need = 2 if frame != "tusk-gate" else -14
        while floor_distance(x, y - ry * 0.6) < need and scale < 1.2:
            scale += 0.008
            x, y = on_room(room, angle, scale)
        if floor_distance(x, y - ry * 0.6) < need:
            continue  # boca de túnel
        x += rng.randrange(-4, 5)
        x, y = max(34, min(WIDTH - 34, x)), max(84 if frame == "totem" else 64, min(HEIGHT - 4, y))
        out.append((frame, x, y))
    return tuple(out)


def scattered():
    """Enfeites sem colisão: ossadas, cogumelos luminosos, ninhos e restos, junto às paredes."""
    out = []
    plan = (
        (0, (("soft-nest-a", 138, 0.86), ("soft-bones-a", 196, 0.84), ("soft-glow-a", 112, 0.92),
             ("soft-bones-b", 52, 0.84), ("soft-glow-b", 236, 0.95), ("soft-skulls", 150, 0.93),
             ("soft-glow-c", 4, 0.93), ("soft-bones-c", 292, 0.90), ("soft-glow-b", 76, 0.93))),
        (1, (("soft-glow-a", 214, 0.94), ("soft-bones-c", 56, 0.86), ("soft-nest-b", 326, 0.86),
             ("soft-glow-c", 152, 0.92), ("soft-skulls", 258, 0.94), ("soft-bones-a", 176, 0.82),
             ("soft-glow-b", 30, 0.93), ("soft-bones-b", 112, 0.90), ("soft-glow-a", 348, 0.90))),
        (2, (("soft-glow-b", 204, 0.93), ("soft-bones-b", 240, 0.90), ("soft-nest-a", 56, 0.84),
             ("soft-glow-a", 338, 0.92), ("soft-skulls", 118, 0.92), ("soft-bones-c", 160, 0.86),
             ("soft-glow-c", 272, 0.96), ("soft-bones-a", 6, 0.86), ("soft-glow-b", 94, 0.95))),
        (3, (("soft-skulls", 232, 0.93), ("soft-bones-a", 34, 0.86), ("soft-nest-b", 150, 0.86),
             ("soft-glow-a", 204, 0.94), ("soft-bones-b", 326, 0.90), ("soft-skulls", 308, 0.93),
             ("soft-bones-c", 106, 0.90), ("soft-glow-c", 14, 0.93), ("soft-glow-b", 126, 0.94),
             ("soft-skulls", 56, 0.90), ("soft-bones-a", 256, 0.90))),
    )
    for room, items in plan:
        for frame, angle, scale in items:
            out.append((frame, *on_room(room, angle, scale)))
    return tuple(out)


def wall_obstacles():
    """Elipses que fecham a rocha em volta do piso, numa grade desencontrada."""
    out = []
    for row, y in enumerate(range(12, HEIGHT + 20, 24)):
        for x in range(8 + (row % 2) * 20, WIDTH + 20, 40):
            d = floor_distance(min(x, WIDTH - 1), min(y, HEIGHT - 1))
            if 19 <= d <= 46:
                out.append((x, min(y, HEIGHT - 1), 30, 20))
    return out


# --- objetos ---------------------------------------------------------------------


def stalagmite(seed, spikes):
    """`spikes`: (dx, meia largura, altura), do fundo para a frente."""
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    for dx, half, height in spikes:
        def draw(layer, dx=dx, half=half, height=height):
            lean = rng.uniform(-0.08, 0.08)
            for k in range(height):
                t = k / height
                w = half * (1 - t) ** 0.72 + 0.6 + math.sin(k / 4.5 + dx) * 0.8 * (1 - t)
                cx = x + dx + lean * k
                for px in range(int(cx - w), int(cx + w) + 1):
                    u = (px + 0.5 - cx) / max(1.0, w)
                    level = 6 if u < -0.55 else 5 if u < -0.1 else 4 if u < 0.4 else 3
                    grain = value_noise(px / 2.0, (base - k) / 6.0, seed)
                    level += -1 if grain > 0.66 else 1 if grain < 0.2 else 0
                    if k % 11 < 2 and u > -0.5:
                        level -= 1
                    layer.set(px, base - k, pick(ROCK, level))
            layer.line(x + dx - half * 0.4, base - 3, x + dx - 1 + lean * height, base - height + 5, ROCK[7])

        kit.layered(img, DARK, draw)
    for dx in (-16, -3, 14):
        kit.layered(img, DARK, lambda l, dx=dx: kit.rock_shape(l, x + dx, base + 1, rng.uniform(6, 9), 8, rng, ROCK[1:]))
    return kit.framed(img, x, DARK)


def boulder(seed, pieces, mossy=0, dim=False):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    tones = [ROCK[0], ROCK[0], ROCK[1], ROCK[1], ROCK[2], ROCK[2], ROCK[3]] if dim else list(ROCK[1:])
    for dx, lift, rx, height in pieces:
        kit.layered(img, DARK, lambda l: kit.rock_shape(l, x + dx, base - lift, rx, height, rng, tones))
        if mossy:
            kit.moss(img, rng, x + dx - rx * 0.2, base - lift - height * 0.7, rx * 0.7, height * 0.2, mossy, GLOW[:4])
    return kit.framed(img, x, DARK)


def torch(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def pole(layer):
        layer.poly(((x - 3, base), (x - 2, base - 38), (x + 2, base - 38), (x + 3, base)), WOOD[2])
        layer.line(x - 2, base - 1, x - 2, base - 37, WOOD[4])
        layer.line(x + 2, base - 1, x + 2, base - 37, WOOD[1])
        for y in (base - 34, base - 31, base - 12):
            layer.line(x - 3, y, x + 3, y, BONE[1])
        layer.poly(((x - 6, base - 45), (x + 6, base - 45), (x + 3, base - 38), (x - 3, base - 38)), ROCK[4])
        layer.line(x - 6, base - 45, x + 5, base - 45, ROCK[6])

    kit.layered(img, DARK, pole)
    for dx in (-5, 4):
        kit.layered(img, DARK, lambda l, dx=dx: kit.rock_shape(l, x + dx, base + 1, 6, 6, rng, ROCK[1:]))
    img = kit.framed(img, x, DARK)
    return flame(img, 6, 15)


def flame(frame, rx, height, offset=45):
    """Chama sem contorno escuro, sobre o bocal já recortado."""
    extra = height + 4
    out = Image(frame.w, frame.h + max(0, offset + extra - frame.h))
    out.paste(frame, 0, out.h - frame.h)
    cx, foot = out.w // 2, out.h - offset
    for width, tall, color_index in ((rx, height, FIRE[1]), (rx * 0.72, height * 0.76, FIRE[2]),
                                     (rx * 0.45, height * 0.54, FIRE[3]), (rx * 0.22, height * 0.3, FIRE[4])):
        for k in range(int(tall)):
            t = k / tall
            w = width * math.sin(math.pi * (0.28 + t * 0.72)) + math.sin(k / 2.3) * 0.8 * t
            sway = math.sin(k / 4.0) * 1.6 * t
            for px in range(int(cx + sway - w), int(cx + sway + w) + 1):
                out.set(px, foot - k, color_index)
    for dx, dy in ((-4, height + 1), (3, height + 3), (1, height - 1)):
        out.set(cx + dx, foot - dy, FIRE[3])
    return out


def brazier(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def bowl(layer):
        for dx, lean in ((-12, -3), (12, 3), (0, 0)):
            layer.line(x + dx + lean, base, x + dx // 2, base - 22, ROCK[5])
            layer.line(x + dx + lean + 1, base, x + dx // 2 + 1, base - 22, ROCK[2])
        layer.ellipse(x, base - 26, 17, 9, ROCK[3])
        layer.poly(((x - 17, base - 28), (x + 17, base - 28), (x + 12, base - 18), (x - 12, base - 18)), ROCK[4])
        layer.ellipse(x, base - 29, 17, 5, ROCK[6])
        layer.ellipse(x, base - 29, 13, 3, FIRE[1])
        for dx in (-10, 0, 10):
            layer.ellipse(x + dx, base - 22, 2, 2, BONE[1])

    kit.layered(img, DARK, bowl)
    return flame(kit.framed(img, x, DARK), 12, 27, offset=28)


def tusk(layer, x, base, side, reach, height, width):
    """Presa curva que sobe e se volta para dentro."""
    steps = int(height * 1.6)
    for i in range(steps + 1):
        t = i / steps
        px = x + side * reach * (math.sin(t * math.pi * 0.82) - t * 0.18)
        py = base - height * t
        r = width / 2 * (1 - t) + 0.8
        for yy in range(int(py - r), int(py + r) + 1):
            for xx in range(int(px - r), int(px + r) + 1):
                if (xx + 0.5 - px) ** 2 + (yy + 0.5 - py) ** 2 <= r * r:
                    u = (xx + 0.5 - px) / r
                    layer.set(xx, yy, BONE[3 if u < -0.45 else 2 if u < 0.3 else 1])
    for k in range(2, 5):
        t = k / 8
        px = x + side * reach * (math.sin(t * math.pi * 0.82) - t * 0.18)
        r = width / 2 * (1 - t)
        layer.line(px - r, base - height * t, px + r, base - height * t + 2, BONE[0])


def skull(layer, x, y, size=1.0):
    """Crânio de javali em três quartos de cima: caixa larga, órbitas fundas, focinho comprido e presas."""
    s = size
    head = ((x - 10 * s, y - 9 * s), (x - 6 * s, y - 13 * s), (x + 6 * s, y - 13 * s), (x + 10 * s, y - 9 * s),
            (x + 8 * s, y - 3 * s), (x + 4 * s, y + 1 * s), (x + 3.5 * s, y + 9 * s), (x - 3.5 * s, y + 9 * s),
            (x - 4 * s, y + 1 * s), (x - 8 * s, y - 3 * s))
    layer.poly(head, BONE[2])
    # Lado direito na sombra, testa e cana do focinho na luz.
    layer.poly(((x + 4 * s, y - 12 * s), (x + 10 * s, y - 9 * s), (x + 8 * s, y - 3 * s), (x + 4 * s, y + 1 * s),
                (x + 3.5 * s, y + 9 * s), (x + 1 * s, y + 9 * s), (x + 2 * s, y - 2 * s)), BONE[1])
    layer.poly(((x - 6 * s, y - 12 * s), (x + 1 * s, y - 12 * s), (x - 1 * s, y - 8 * s), (x - 6 * s, y - 9 * s)), BONE[3])
    layer.line(x - 1 * s, y - 6 * s, x - 1.5 * s, y + 6 * s, BONE[3])
    layer.line(x, y - 11 * s, x, y - 7 * s, BONE[0])
    for side in (-1, 1):
        layer.ellipse(x + side * 5 * s, y - 5.5 * s, 2.9 * s, 2.7 * s, BONE[0])
        layer.ellipse(x + side * 4.8 * s, y - 5.2 * s, 2.1 * s, 2.0 * s, DARK)
        layer.line(x + side * 8.5 * s, y - 9 * s, x + side * 2 * s, y - 7.5 * s, BONE[1])
        layer.ellipse(x + side * 1.7 * s, y + 7 * s, 1.0 * s, 1.0 * s, DARK)
        for k in range(int(10 * s) + 1):
            t = k / (10 * s)
            px = x + side * (3.5 + math.sin(t * 2.2) * 6) * s
            py = y + (5 - t * 9) * s
            layer.line(px, py, px + side * (1 - t) * 1.8 * s, py, BONE[3 if t > 0.35 else 1])
            layer.set(int(px), int(py) + 1, BONE[0])
    layer.line(x - 3 * s, y + 3 * s, x + 3 * s, y + 3 * s, BONE[0])


def tusk_pair(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    kit.layered(img, DARK, lambda l: tusk(l, x - 13, base - 4, -1, 16, 50, 11))
    kit.layered(img, DARK, lambda l: tusk(l, x + 13, base - 4, 1, 14, 42, 10))
    for dx, w, h in ((-13, 12, 13), (13, 11, 12), (0, 9, 10)):
        kit.layered(img, DARK, lambda l, dx=dx, w=w, h=h: kit.rock_shape(l, x + dx, base, w, h, rng, ROCK[1:]))
    return kit.framed(img, x, DARK)


def tusk_gate(seed):
    """Troféu do chefe: duas presas gigantes em arco, crânios e peles sobre um altar de pedra."""
    rng = random.Random(seed)
    img, x, base = kit.canvas(320, 240)

    def slab(layer):
        layer.poly(((x - 62, base - 28), (x + 62, base - 28), (x + 54, base - 40), (x - 54, base - 40)), ROCK[6])
        layer.poly(((x - 62, base - 28), (x + 62, base - 28), (x + 60, base - 6), (x - 60, base - 6)), ROCK[4])
        layer.line(x - 54, base - 40, x + 54, base - 40, ROCK[7])
        for dx in (-34, -2, 30):
            layer.line(x + dx, base - 27, x + dx + 3, base - 8, ROCK[2])

    kit.layered(img, DARK, slab)
    # Pele estendida sobre o altar.
    def hide(layer):
        layer.poly(((x - 24, base - 40), (x + 24, base - 40), (x + 20, base - 16), (x + 9, base - 21), (x + 1, base - 12),
                    (x - 9, base - 20), (x - 21, base - 15)), WOOD[3])
        layer.line(x - 24, base - 39, x + 23, base - 39, WOOD[4])
        for _ in range(46):
            px, py = x + rng.randrange(-20, 20), base - rng.randrange(20, 38)
            layer.line(px, py, px - 1, py + 2, WOOD[2])

    kit.layered(img, DARK, hide)
    kit.layered(img, DARK, lambda l: tusk(l, x - 66, base - 8, -1, 30, 130, 24))
    kit.layered(img, DARK, lambda l: tusk(l, x + 66, base - 8, 1, 30, 130, 24))
    for side in (-1, 1):
        for dx, w, h in ((66, 20, 26), (84, 13, 17), (50, 11, 13)):
            kit.layered(img, DARK, lambda l, dx=dx, w=w, h=h: kit.rock_shape(l, x + side * dx, base, w, h, rng, ROCK[1:]))
        # Laços de couro nas presas.
        px = x + side * 92
        for k in (0, 4, 8):
            img.line(px - 9, base - 52 - k, px + 9, base - 56 - k, WOOD[3])
    kit.layered(img, DARK, lambda l: skull(l, x, base - 52, 1.9))
    kit.layered(img, DARK, lambda l: skull(l, x - 40, base - 40, 1.0))
    kit.layered(img, DARK, lambda l: skull(l, x + 40, base - 40, 1.0))
    for dx in (-22, 22):
        kit.layered(img, DARK, lambda l, dx=dx: tusk(l, x + dx, base - 40, 1 if dx > 0 else -1, 7, 20, 6))
    return kit.framed(img, x, DARK)


def tusk_rack(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def frame(layer):
        for dx in (-28, 28):
            layer.poly(((x + dx - 3, base), (x + dx - 2, base - 50), (x + dx + 3, base - 50), (x + dx + 4, base)), WOOD[2])
            layer.line(x + dx - 2, base - 49, x + dx - 2, base - 1, WOOD[4])
        for y in (base - 46, base - 24):
            layer.poly(((x - 36, y), (x + 36, y - 2), (x + 36, y + 3), (x - 36, y + 5)), WOOD[3])
            layer.line(x - 36, y, x + 36, y - 2, WOOD[4])

    kit.layered(img, DARK, frame)
    for i, dx in enumerate((-18, -5, 8, 20)):
        def hang(layer, dx=dx, i=i):
            top = base - 43 + (i % 2) * 2
            for k in range(20 + i % 3 * 4):
                t = k / (20 + i % 3 * 4)
                px = x + dx + math.sin(t * 2.6) * 5
                r = 3.6 * (1 - t) + 0.6
                layer.line(px - r, top + k, px + r, top + k, BONE[2])
                layer.set(int(px - r), top + k, BONE[3])
            layer.line(x + dx - 3, top, x + dx + 3, top, WOOD[1])

        kit.layered(img, DARK, hang)
    kit.layered(img, DARK, lambda l: skull(l, x, base - 52, 1.2))
    return kit.framed(img, x, DARK)


def totem(seed):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def pole(layer):
        layer.poly(((x - 4, base), (x - 3, base - 56), (x + 3, base - 56), (x + 4, base)), WOOD[2])
        layer.line(x - 3, base - 55, x - 3, base - 1, WOOD[4])
        layer.line(x - 17, base - 38, x + 17, base - 42, WOOD[3])
        layer.line(x - 17, base - 37, x + 17, base - 41, WOOD[1])

    kit.layered(img, DARK, pole)
    for side, y in ((-1, base - 38), (1, base - 42)):
        kit.layered(img, DARK, lambda l, side=side, y=y: tusk(l, x + side * 16, y + 13, side, 3, 14, 5))
    kit.layered(img, DARK, lambda l: skull(l, x, base - 60, 1.5))
    kit.layered(img, DARK, lambda l: skull(l, x + rng.uniform(-1, 1), base - 24, 0.9))
    for dx, w, h in ((-7, 9, 10), (7, 8, 8)):
        kit.layered(img, DARK, lambda l, dx=dx, w=w, h=h: kit.rock_shape(l, x + dx, base + 1, w, h, rng, ROCK[1:]))
    return kit.framed(img, x, DARK)


def bone(layer, x0, y0, x1, y1):
    layer.line(x0, y0, x1, y1, BONE[2])
    layer.line(x0, y0 + 1, x1, y1 + 1, BONE[1])
    for px, py in ((x0, y0), (x1, y1)):
        layer.ellipse(px + 0.5, py, 1.8, 1.5, BONE[2])
        layer.set(int(px), int(py) - 1, BONE[3])


def ribcage(seed):
    img, x, base = kit.canvas()

    def draw(layer):
        bone(layer, x - 34, base - 5, x + 30, base - 13)
        for i in range(6):
            cx = x - 24 + i * 10
            height = 30 - abs(i - 2) * 4
            top = base - 6 - i * 1.3
            for k in range(30):
                a = math.pi * k / 29 * 0.92
                px = cx - math.cos(a) * 7 + 5
                py = top - math.sin(a) * height
                layer.ellipse(px, py, 1.6, 1.6, BONE[2 if k < 16 else 1])
                layer.set(int(px) - 1, int(py) - 1, BONE[3])
        skull(layer, x + 36, base - 9, 1.1)

    kit.layered(img, DARK, draw)
    return kit.framed(img, x, DARK)


def bones(seed, count, skulls, spread, spine=0):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def draw(layer):
        for _ in range(count):
            px, py = x + rng.uniform(-spread, spread), base - rng.uniform(2, 11)
            a = rng.uniform(-0.5, 0.5) + rng.choice((0, 0, 1.2))
            length = rng.uniform(8, 17)
            bone(layer, px, py, px + math.cos(a) * length, py - abs(math.sin(a)) * length * 0.6)
        # Espinha: vértebras em curva com costelas curtas.
        for i in range(spine):
            px = x - spine * 3 + i * 6
            py = base - 6 - math.sin(i / max(1, spine - 1) * math.pi) * 5
            layer.ellipse(px, py, 2.6, 2.2, BONE[2])
            layer.set(int(px) - 1, int(py) - 1, BONE[3])
            if 1 < i < spine - 2 and i % 2 == 0:
                layer.line(px, py, px - 4, py + 7, BONE[1])
                layer.line(px + 1, py, px + 4, py - 8, BONE[2])
        for i in range(skulls):
            skull(layer, x + rng.uniform(-spread, spread) * 0.8, base - 9 - (i % 2) * 6, rng.uniform(0.65, 0.85))

    kit.layered(img, DARK, draw)
    return kit.framed(img, x, DARK)


def nest(seed):
    """Cama de palha e peles, com ossos roídos."""
    rng = random.Random(seed)
    img, x, base = kit.canvas()
    img.ellipse(x, base - 13, 34, 13, STRAW[0])
    for _ in range(520):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(0.35, 1.08)
        px, py = x + math.cos(a) * 33 * r, base - 13 + math.sin(a) * 13 * r
        lean = a + math.pi / 2 + rng.uniform(-0.6, 0.6)
        lit = 3 if math.sin(a) < -0.2 else 2 if r > 0.7 else 1
        img.line(px, py, px + math.cos(lean) * 7, py + math.sin(lean) * 3, STRAW[min(4, lit + (rng.random() < 0.15))])
    img.ellipse(x + 2, base - 13, 18, 6, WOOD[2])
    img.ellipse(x - 1, base - 14, 13, 4, WOOD[3])
    bone(img, x - 12, base - 14, x + 2, base - 10)
    bone(img, x + 8, base - 17, x + 17, base - 14)
    return kit.framed(img, x, DARK)


def glow_shrooms(seed, caps):
    rng = random.Random(seed)
    img, x, base = kit.canvas()

    def draw(layer):
        for dx, height, size in caps:
            layer.poly(((x + dx - 1, base), (x + dx - 1, base - height), (x + dx + 2, base - height), (x + dx + 2, base)), GLOW[2])
            layer.ellipse(x + dx + 0.5, base - height, size, size * 0.62, GLOW[2])
            layer.ellipse(x + dx, base - height - 1, size * 0.72, size * 0.4, GLOW[3])
            layer.set(int(x + dx - size * 0.3), int(base - height - 2), GLOW[4])
            layer.set(int(x + dx - size * 0.3) + 1, int(base - height - 2), GLOW[4])

    kit.layered(img, DARK, draw)
    for dx in (-10, 8):
        kit.layered(img, DARK, lambda l, dx=dx: kit.rock_shape(l, x + dx, base + 1, rng.uniform(5, 8), 6, rng, ROCK[1:]))
    return kit.framed(img, x, DARK)


def build_props():
    return {
        "stalagmite-a": stalagmite(11, ((-6, 11, 66), (10, 8, 40), (-15, 6, 22))),
        "stalagmite-b": stalagmite(13, ((7, 13, 86), (-11, 10, 52), (17, 6, 28))),
        "stalagmite-c": stalagmite(17, ((0, 9, 38), (10, 6, 22))),
        "boulder-a": boulder(19, ((-9, 6, 19, 36), (13, 1, 15, 25), (-2, 0, 10, 12)), 8),
        "boulder-b": boulder(23, ((0, 3, 17, 34), (13, 0, 9, 14))),
        "boulder-low": boulder(29, ((-9, 1, 14, 18), (9, 0, 13, 15)), 10),
        "torch": torch(37),
        "brazier": brazier(41),
        "ribcage": ribcage(43),
        "totem": totem(47),
        "tusk-rack": tusk_rack(53),
        "tusk-gate": tusk_gate(59),
        "tusk-pair": tusk_pair(61),
        # Só preenchem além das bordas: rocha apagada, que não disputa a vista com o covil.
        "rockwall-wide": boulder(67, ((-40, 14, 34, 66), (6, 22, 40, 82), (46, 8, 30, 54), (-14, 0, 34, 44), (30, 0, 26, 34)), dim=True),
        "rockwall-small": boulder(71, ((-14, 12, 27, 56), (18, 4, 24, 46), (-6, 0, 22, 28)), dim=True),
        "soft-bones-a": bones(73, 4, 1, 18),
        "soft-bones-b": bones(79, 2, 0, 16, spine=9),
        "soft-bones-c": bones(83, 9, 0, 20),
        "soft-skulls": bones(89, 2, 3, 19),
        "soft-nest-a": nest(97),
        "soft-nest-b": nest(101),
        "soft-glow-a": glow_shrooms(103, ((-8, 8, 5), (2, 16, 7), (11, 9, 4), (-1, 5, 3))),
        "soft-glow-b": glow_shrooms(107, ((-5, 12, 6), (7, 7, 4), (12, 13, 3))),
        "soft-glow-c": glow_shrooms(109, ((-9, 6, 3), (-2, 10, 5), (8, 5, 3), (4, 17, 5))),
    }


# --- chão ------------------------------------------------------------------------


def voronoi(x, y, cw, ch, seed):
    """Célula da rocha: (valor da célula, distância à fresta, deslocamento ao centro)."""
    gx, gy = int(x // cw), int(y // ch)
    first = second = 1e18
    nearest = (0, 0, 0.0, 0.0)
    for j in (gy - 1, gy, gy + 1):
        for i in (gx - 1, gx, gx + 1):
            px = (i + 0.15 + hash2(i, j, seed) * 0.7) * cw
            py = (j + 0.15 + hash2(i, j, seed + 1) * 0.7) * ch
            d = (x - px) ** 2 + ((y - py) * cw / ch) ** 2
            if d < first:
                second, first = first, d
                nearest = (i, j, (x - px) / cw, (y - py) / ch)
            elif d < second:
                second = d
    i, j, ux, uy = nearest
    return hash2(i, j, seed + 2), math.sqrt(second) - math.sqrt(first), ux, uy


def below_floor():
    """Para cada pixel de rocha, quantos pixels abaixo começa o piso (0: não há piso perto)."""
    gap = bytearray(WIDTH * HEIGHT)
    for x in range(WIDTH):
        run = 0
        for y in range(HEIGHT - 1, -1, -1):
            key = y * WIDTH + x
            if FIELD[key] < 0:
                run = 1
            elif run and run <= 90:
                gap[key] = run
                run += 1
            else:
                run = 0
    return gap


def paint_walls(img, gap):
    for y in range(HEIGHT):
        for x in range(WIDTH):
            key = y * WIDTH + x
            d = FIELD[key]
            if d < 0:
                continue
            face = FACE - 10 + value_noise(x / 46, y / 300, SEED + 20) * 20
            rise = gap[key]
            if rise and rise <= face:
                # Paredão visto de frente: colunas de rocha com o lado esquerdo iluminado e estratos.
                warp = value_noise(x / 30, y / 22, SEED + 21) * 9
                value, seam, ux, _ = voronoi(x + warp * 0.6, y * 0.34 + warp, 24, 17, SEED + 22)
                level = 3.5 + (value - 0.5) * 1.7 - ux * 2.3
                if seam < 2.4:
                    level = 1.4
                t = rise / face
                level += 1.1 if t > 0.86 else 0
                level -= 1.3 if t < 0.16 else 0.5 if t < 0.3 else 0
                if (rise + int(value_noise(x / 15, y / 40, SEED + 23) * 7)) % 21 < 2:
                    level -= 0.9
                if rise > face - 3:
                    level = 6 if value > 0.3 else 5
                elif rise <= 3:
                    level = 1
                img.px[key] = ROCK[max(1, min(7, int(level)))]
                continue
            # Topo da rocha: blocos que escurecem longe do piso.
            warp_x = (value_noise(x / 25, y / 25, SEED + 24) - 0.5) * 18
            warp_y = (value_noise(x / 25, y / 25, SEED + 25) - 0.5) * 14
            value, seam, ux, uy = voronoi(x + warp_x, y + warp_y, 46, 30, SEED + 26)
            near = min(d, max(0, rise - face) if rise else d)
            level = 3.6 - near / 30 + (value - 0.5) * 1.6 - (ux * 0.9 + uy * 1.8)
            if seam < 2.0:
                level -= 1.6
            if near > 80:
                level = min(level, 2.2 if value > 0.62 and seam >= 2.0 else 1.4 if value > 0.24 and seam >= 2.0 else 0.4)
            if d < 7:
                level = 5.6 if d > 2.5 else 1.0
            img.px[key] = ROCK[max(0, min(6, int(level)))]


def paint_floor(img, levels):
    for y in range(HEIGHT):
        for x in range(WIDTH):
            key = y * WIDTH + x
            d = FIELD[key]
            if d >= 0:
                continue
            big = value_noise(x / 150, y / 110, SEED + 30)
            mid = value_noise(x / 46, y / 32, SEED + 31)
            fine = value_noise(x / 9, y / 6, SEED + 32)
            v = 4.9 + (big - 0.5) * 1.4 + (mid - 0.5) * 0.8 + (fine - 0.5) * 0.36
            if d > -34:
                v -= (1 + d / 34) * 1.9
            level = max(1, min(6, int(v)))
            levels[key] = level
            img.px[key] = FLOOR[level]


def floor_points(rng, count, margin=12):
    placed = 0
    while placed < count:
        x, y = rng.randrange(8, WIDTH - 16), rng.randrange(8, HEIGHT - 12)
        if FIELD[y * WIDTH + x] < -margin:
            placed += 1
            yield x, y


def mark(img, x, y, color_index):
    if 0 <= x < WIDTH and 0 <= y < HEIGHT:
        img.set(int(x), int(y), color_index)


def claws(img, rng, x, y, length, angle, dark, light):
    """Quatro arranhões paralelos."""
    nx, ny = -math.sin(angle), math.cos(angle)
    for i in range(4):
        size = length * (0.75 + 0.25 * math.sin((i + 0.6) / 4 * math.pi))
        sx, sy = x + nx * i * 5, y + ny * i * 5
        for k in range(int(size)):
            t = k / size
            px = sx + math.cos(angle) * k + nx * math.sin(t * 2.4) * 2.5
            py = sy + math.sin(angle) * k + ny * math.sin(t * 2.4) * 2.5
            mark(img, px, py, dark)
            mark(img, px, py + 1, light)
            if 0.22 < t < 0.68:
                mark(img, px + 1, py, dark)


def paw(img, x, y, angle, color_index):
    img.ellipse(x, y, 3.2, 2.4, color_index)
    for spread in (-0.8, -0.27, 0.27, 0.8):
        img.ellipse(x + math.cos(angle + spread) * 5.4, y + math.sin(angle + spread) * 4.0, 1.3, 1.1, color_index)


def crack(img, rng, x, y, length):
    angle = rng.uniform(0, math.tau)
    for k in range(length):
        if not 0 <= int(x) < WIDTH or not 0 <= int(y) < HEIGHT or FIELD[int(y) * WIDTH + int(x)] > -4:
            return
        mark(img, x, y, FLOOR[2])
        mark(img, x, y + 1, FLOOR[5])
        angle += rng.uniform(-0.5, 0.5)
        x += math.cos(angle)
        y += math.sin(angle) * 0.6
        if k == length // 2 and length > 24:
            crack(img, rng, x, y, length // 3)


def wall_edge(start, direction, limit=260):
    """Primeiro ponto de rocha a partir de `start` na direção dada."""
    x, y = start
    for k in range(limit):
        px, py = int(x + direction[0] * k), int(y + direction[1] * k)
        if not 0 <= px < WIDTH or not 0 <= py < HEIGHT or FIELD[py * WIDTH + px] >= 0:
            return px, py
    return None


def mouth(img, rng, x, y, width, height):
    """Boca de túnel cavada no paredão: batentes de rocha, escuro em degradê e terra revirada no pé."""
    for grow, color_index in ((5, ROCK[5]), (3, ROCK[6]), (1, ROCK[2]), (-1, DARK)):
        half = width / 2 + grow
        arch = height - half
        for py in range(int(y - height - grow), y + 1):
            over = (y - arch) - py
            span = half if over <= 0 else half * math.sqrt(max(0.0, 1 - (over / (half + 0.01)) ** 2))
            jag = (value_noise(py / 3.0, grow * 7.0, x) - 0.5) * 4
            for px in range(int(x - span + jag), int(x + span + jag) + 1):
                mark(img, px, py, color_index)
    for dx, dy, r in ((-6, 3, 9), (6, 4, 10), (0, 8, 7)):
        for py in range(y + dy - 4, y + dy + 4):
            for px in range(x + dx - r, x + dx + r):
                if ((px - x - dx) / r) ** 2 + ((py - y - dy) / 3.6) ** 2 <= 1 and hash2(px // 2, py // 2, x) > 0.3:
                    mark(img, px, py, FLOOR[2 if py > y + dy else 3])
    for _ in range(7):
        kit.pebble(img, x + rng.randrange(-width, width), y + rng.randrange(2, 13), rng.choice((0, 2)),
                   FLOOR[7], FLOOR[5], FLOOR[2])


def burrow(img, rng, x, y, out_x, out_y):
    """Toca no chão junto à parede, com borda de terra revirada."""
    for py in range(int(y - 17), int(y + 18)):
        for px in range(int(x - 33), int(x + 34)):
            if not 0 <= px < WIDTH or not 0 <= py < HEIGHT:
                continue
            d = math.hypot((px - x) / 24, (py - y) / 12) + (value_noise(px / 6, py / 5, x) - 0.5) * 0.45
            if d < 0.55:
                img.set(px, py, DARK)
            elif d < 0.8:
                img.set(px, py, ROCK[1] if py < y else ROCK[2])
            elif d < 1.0:
                img.set(px, py, FLOOR[2])
            elif d < 1.32 and hash2(px // 3, py // 2, y) > 0.45:
                img.set(px, py, FLOOR[6] if py < y else FLOOR[5])
    for _ in range(9):
        a = rng.uniform(0, math.tau)
        kit.pebble(img, x + math.cos(a) * rng.uniform(26, 36), y + math.sin(a) * rng.uniform(13, 20), rng.choice((0, 1, 2)),
                   FLOOR[7], FLOOR[5], FLOOR[2])
    angle = math.atan2(-out_y, -out_x)
    claws(img, rng, x - out_x * 30, y - out_y * 20, 15, angle + 0.15, FLOOR[2], FLOOR[6])


def openings(img, rng):
    """Uma boca ou toca atrás de cada surgimento, na direção de fora da sala."""
    used = []
    for index, (x, y) in enumerate(SPAWNS):
        cx, cy, rx, ry = ROOMS[index // 12]
        ux, uy = (x - cx) / rx, (y - cy) / ry
        size = math.hypot(ux, uy)
        ux, uy = ux / size, uy / size
        edge = wall_edge((x, y), (ux, uy), 180)
        if not edge or any(math.dist(edge, other) < 66 for other in used):
            continue
        ex, ey = edge
        if uy < -0.3:
            used.append(edge)
            # Procura o pé do paredão exatamente acima.
            foot = wall_edge((ex, ey + 26), (0, -1), 60)
            if foot:
                mouth(img, rng, foot[0], foot[1] + 1, rng.randrange(32, 44), rng.randrange(36, 47))
        else:
            used.append(edge)
            bx, by = int(ex - ux * 20), int(ey - uy * 16)
            burrow(img, rng, bx, by, ux, uy)


def litter(img, rng):
    """Detalhe miúdo do piso: rachaduras, pedriscos, lascas de osso, palha, pegadas e arranhões."""
    for x, y in floor_points(rng, 150, 20):
        crack(img, rng, x, y, rng.randrange(10, 40))
    for x, y in floor_points(rng, 760):
        kit.pebble(img, x, y, rng.choice((0, 0, 2, 2, 1)), FLOOR[7], FLOOR[5], FLOOR[2])
    for x, y in floor_points(rng, 90, 18):
        for _ in range(rng.randrange(4, 11)):
            px, py = x + rng.randrange(-14, 15), y + rng.randrange(-7, 8)
            img.line(px, py, px + rng.randrange(2, 7), py + rng.randrange(-2, 3), STRAW[rng.choice((1, 1, 2))])
    for x, y in floor_points(rng, 64, 24):
        a = rng.uniform(0, math.tau)
        ex, ey = x + math.cos(a) * 6, y + math.sin(a) * 3.6
        img.line(x, y + 1, ex, ey + 1, FLOOR[2])
        img.line(x, y, ex, ey, BONE[rng.choice((0, 0, 1))])
        img.set(x, y - 1, BONE[1])
    # Pegadas em fila cruzando as salas.
    for x, y in floor_points(rng, 40, 60):
        a = rng.uniform(0, math.tau)
        for step in range(rng.randrange(3, 7)):
            px = x + math.cos(a) * step * 17 - math.sin(a) * (step % 2) * 9
            py = y + math.sin(a) * step * 11 + math.cos(a) * (step % 2) * 6
            if 0 <= int(px) < WIDTH and 0 <= int(py) < HEIGHT and FIELD[int(py) * WIDTH + int(px)] < -20:
                paw(img, px, py, a, FLOOR[3])
    # Arranhões nas salas, mais longos e claros na do chefe.
    for room, (cx, cy, rx, ry) in enumerate(ROOMS):
        for _ in range(5 if room < 3 else 10):
            a, r = rng.uniform(0, math.tau), rng.uniform(0.3, 0.82)
            claws(img, rng, cx + math.cos(a) * rx * r, cy + math.sin(a) * ry * r,
                  rng.randrange(18, 30) + (10 if room == 3 else 0), rng.uniform(0.6, 2.4), FLOOR[2], FLOOR[6])
    # Manchas de terra pisada e de cascalho, discretas.
    for room, (cx, cy, rx, ry) in enumerate(ROOMS):
        for _ in range(9):
            px, py = cx + rng.uniform(-0.62, 0.62) * rx, cy + rng.uniform(-0.58, 0.58) * ry
            for _ in range(rng.randrange(10, 30)):
                kit.pebble(img, px + rng.gauss(0, 15), py + rng.gauss(0, 8), rng.choice((0, 2, 2)),
                           FLOOR[6], FLOOR[5], FLOOR[3])


def arena(img, rng):
    """Sala do chefe: círculo de presas quebradas e terra escura no meio."""
    cx, cy = ROOMS[3][0], ROOMS[3][1]
    for step in range(72):
        if hash2(step // 3, 5, SEED) < 0.18:
            continue
        a = step / 72 * math.tau
        x, y = cx + math.cos(a) * 292 + rng.uniform(-4, 4), cy + math.sin(a) * 176 + rng.uniform(-3, 3)
        size = rng.choice((7, 8, 10, 12))
        kit.flagstone(img, rng, x, y, size, size * 0.55, (FLOOR[2], FLOOR[4], FLOOR[5], FLOOR[6], FLOOR[7]), FLOOR[1])
        if step % 6 == 0:
            bone(img, x - 7, y + 9, x + 8, y + 5)


def shadows(img, gap, rng):
    mask = set()
    for frame, x, y in PLACEMENTS:
        rx, ry = FOOTPRINTS[frame]
        if frame == "tusk-gate":
            kit.shadow_ellipse(mask, WIDTH, HEIGHT, x + 26, y - 2, 116, 22, rim=0.14)
        else:
            kit.shadow_ellipse(mask, WIDTH, HEIGHT, x + rx * 0.34, y - ry * 0.2, rx * 1.2, ry * 0.78, rim=0.22)
    for frame, x, y in SOFT:
        kit.shadow_ellipse(mask, WIDTH, HEIGHT, x + 4, y - 2, 20, 6, rim=0.5)
    # Sombra do paredão e das bordas à esquerda sobre o piso (luz do alto à esquerda).
    for y in range(HEIGHT):
        for x in range(WIDTH):
            key = y * WIDTH + x
            if FIELD[key] >= 0:
                continue
            up, left = (y - 13) * WIDTH + x - 9, y * WIDTH + x - 12
            far = (y - 22) * WIDTH + x - 15
            if (y >= 13 and x >= 9 and FIELD[up] >= 0) or (x >= 12 and FIELD[left] >= 0 and FIELD[key] > -16):
                mask.add(key)
            elif y >= 22 and x >= 15 and FIELD[far] >= 0 and (x + y) % 2 == 0:
                mask.add(key)
    kit.remap(img, sorted(mask), lambda c: (c[0] * 0.64, c[1] * 0.64, c[2] * 0.76))


def lights(img):
    """Poças de luz em degraus: tochas e braseiros quentes, cogumelos frios."""
    warm, cold = (255, 150, 56), (70, 215, 160)
    sources = []
    for frame, x, y in PLACEMENTS:
        if frame == "torch":
            sources.append((x, y - 6, 124, 84, warm, 0.27))
        elif frame == "brazier":
            sources.append((x, y - 6, 190, 126, warm, 0.34))
        elif frame == "tusk-gate":
            sources.append((x, y - 24, 190, 104, warm, 0.13))
    for frame, x, y in SOFT:
        if frame.startswith("soft-glow"):
            sources.append((x, y - 5, 70, 42, cold, 0.27))
    steps = 5
    for index, (cx, cy, rx, ry, color_rgb_value, strength) in enumerate(sources):
        rings = [[] for _ in range(steps)]
        for y in range(max(0, int(cy - ry * 1.25)), min(HEIGHT, int(cy + ry * 1.25) + 1)):
            for x in range(max(0, int(cx - rx * 1.25)), min(WIDTH, int(cx + rx * 1.25) + 1)):
                d = math.hypot((x - cx) / rx, (y - cy) / ry) + (value_noise(x / 13, y / 9, SEED + 90) - 0.5) * 0.34
                if d < 1.0:
                    rings[min(steps - 1, int((1 - d) * steps))].append(y * WIDTH + x)
        for ring, keys in enumerate(rings):
            amount = strength * (ring + 1) / steps
            kit.remap(img, keys, lambda c, amount=amount: kit.mix(c, color_rgb_value, amount))


def build_ground():
    rng = random.Random(SEED)
    img = Image(WIDTH, HEIGHT)
    levels = bytearray(WIDTH * HEIGHT)
    gap = below_floor()
    paint_floor(img, levels)
    arena(img, rng)
    litter(img, rng)
    paint_walls(img, gap)
    openings(img, rng)
    shadows(img, gap, rng)
    lights(img)
    return img


build_field()
PLACEMENTS = wall_props()
SOFT = scattered()


def main():
    solid = [kit.obstacle_of(x, y, FOOTPRINTS[frame]) for frame, x, y in PLACEMENTS]
    solid += wall_obstacles()
    kit.check_layout(solid, ROUTE, SPAWNS, (WIDTH, HEIGHT), (232, 150))
    frames = build_props()
    ground = build_ground()
    aliases = {"thicket-wide": "rockwall-wide", "thicket-small": "rockwall-small", "oak-great": "rockwall-wide",
               "oak-broad": "rockwall-small", "oak-light": "rockwall-small", "pine-tall": "rockwall-wide"}
    kit.write_map("fang-den", "fangDenMap",
                  "Covil das Presas. `route` segue as etapas da dungeon: três salas e a do chefe.",
                  "fang_den.py", ground, frames, aliases, PLACEMENTS + SOFT, solid, ROUTE, SPAWNS, atlas_width=900)


if __name__ == "__main__":
    main()
