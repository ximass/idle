"""Montagem comum da Orla do Bosque e do Matagal Sussurrante: chão, sombras, conferências, atlas e TypeScript.

`pixel.py`, `ground.py`, `props.py` e `green_fields.py` são só importados. As rampas de relva e terra de cada mapa são
trocadas em memória, neste processo, antes de desenhar o chão.
"""
import math
import random
from pathlib import Path

import ground as ground_module
from green_fields import build_atlas, distance_to_ellipse
from ground import Ground, _catmull
from pixel import PALETTE, Image, color_rgb, hash2, pick, value_noise

ROOT = Path(__file__).resolve().parents[4]
WIDTH, HEIGHT = 1536, 1024
ROUTE_CLEARANCE = 150
CLEAR_HALF = (170, 110)
SPAWN_MARGIN = 20
# Enfeites sem colisão, pelo mesmo critério de `test/field-map.test.ts`.
SOFT_PREFIXES = ("tallgrass", "flowers")


def inside_clearing(x, y, route, rx, ry):
    """0 no centro da clareira mais próxima, 1 na borda da elipse `rx` × `ry`."""
    return min(math.hypot((x - cx) / rx, (y - cy) / ry) for cx, cy in route)


def tint(index, gain):
    """Cor `index` multiplicada por `gain`. O PNG indexado tem 256 cores: perto de encher, vale a mais parecida."""
    wanted = tuple(min(255, int(c * g)) for c, g in zip(PALETTE[index], gain))
    near = min(range(1, len(PALETTE)), key=lambda i: sum(w * (a - b) ** 2
                                                         for w, a, b in zip((2, 4, 3), PALETTE[i], wanted)))
    close = max(abs(a - b) for a, b in zip(PALETTE[near], wanted)) <= 3
    return near if close or len(PALETTE) >= 256 else color_rgb(wanted)


class EldoriaGround(Ground):
    """Chão com rampas próprias. `tone(x, y)` soma à altura do tom: clareiras claras, mata escura."""

    def __init__(self, seed, grass, dirt):
        super().__init__(WIDTH, HEIGHT, seed)
        ground_module.GRASS = grass
        ground_module.DIRT = dirt
        self.ramp, self.dirt = grass, dirt

    def meadow(self, tone):
        w, h, seed = self.w, self.h, self.seed
        for y in range(h):
            for x in range(w):
                big = value_noise(x / 190, y / 140, seed + 1)
                mid = value_noise(x / 62, y / 42, seed + 2)
                fine = value_noise(x / 11, y / 7, seed + 3)
                v = 4.1 + (big - 0.5) * 1.5 + (mid - 0.5) * 0.9 + (fine - 0.5) * 0.4 + tone(x, y)
                level = max(1, min(6, int(v)))
                self.level[y * w + x] = level
                self.img.px[y * w + x] = self.ramp[level]

    def earth(self, cx, cy, rx, ry, colors, seed, base=2):
        """Mancha de terra com folhas secas, de borda desfiada pela relva. Poucos tons próximos, para não competir
        com os atores."""
        rng = random.Random(seed)
        for y in range(max(0, int(cy - ry * 1.5)), min(self.h, int(cy + ry * 1.5))):
            for x in range(max(0, int(cx - rx * 1.5)), min(self.w, int(cx + rx * 1.5))):
                d = math.hypot((x - cx) / rx, (y - cy) / ry) + (value_noise(x / 34, y / 22, seed) - 0.5) * 0.66 \
                    + (value_noise(x / 7, y / 5, seed + 1) - 0.5) * 0.18
                patch = value_noise(x / 52, y / 34, seed + 2) + (value_noise(x / 6, y / 4, seed + 3) - 0.5) * 0.16
                if d < 0.86:
                    self.img.px[y * self.w + x] = colors[base + 1 if patch > 0.7 else base - 1 if patch < 0.25 else base]
                elif d < 1.08 and value_noise(x / 4, y / 3, seed + 4) > 0.3 + (d - 0.86) * 2:
                    self.img.px[y * self.w + x] = colors[base - 1]
        # Folhas soltas sobre a terra, mais juntas perto da borda.
        for _ in range(int(rx * ry / 110)):
            a, r = rng.uniform(0, math.tau), rng.random() ** 0.3
            x, y = int(cx + math.cos(a) * rx * r), int(cy + math.sin(a) * ry * r)
            tone = colors[base + rng.choice((-1, -1, 1, 2))]
            self.img.stamp(rng.choice((("aa.", ".aa"), (".a", "aa"), ("aaa",), ("a..", ".aa"))), x, y, {"a": tone})

    def ruts(self, points, offset):
        """Sulcos de roda nas trilhas antigas: traços interrompidos dos dois lados do eixo."""
        samples = _catmull(points, 2.0)
        dirt = set(self.dirt)
        for (ax, ay), (bx, by) in zip(samples, samples[1:]):
            length = math.hypot(bx - ax, by - ay) or 1
            nx, ny = -(by - ay) / length, (bx - ax) / length
            for side in (-1, 1):
                x, y = int(ax + nx * offset * side), int(ay + ny * offset * side * 0.8)
                if value_noise(x / 23, y / 17, self.seed + 27) < 0.34:
                    continue
                for dy, level in ((0, 2), (1, 2), (2, 5)):
                    if self.img.get(x, y + dy) in dirt:
                        self.img.set(x, y + dy, self.dirt[level])

    def shade(self, mask):
        """Como em `Ground.shade`, mas aproveita a cor mais próxima quando a paleta indexada está cheia."""
        table = {}
        for key in mask:
            index = self.img.px[key]
            if index not in table:
                table[index] = tint(index, (0.60, 0.69, 0.86))
            self.img.px[key] = table[index]

    def lighten(self, spots, gain=(1.13, 1.12, 1.02)):
        """Luz filtrada: manchas um pouco mais claras e quentes. Cada cor ganha uma única variante."""
        table, done = {}, set()
        for cx, cy, rx, ry in spots:
            for y in range(max(0, int(cy - ry)), min(self.h, int(cy + ry) + 1)):
                for x in range(max(0, int(cx - rx)), min(self.w, int(cx + rx) + 1)):
                    key = y * self.w + x
                    d = math.hypot((x - cx) / rx, (y - cy) / ry) + (value_noise(x / 9, y / 6, self.seed + 60) - 0.5) * 0.7
                    if d > 1 or key in done:
                        continue
                    done.add(key)
                    index = self.img.px[key]
                    if index not in table:
                        table[index] = tint(index, gain)
                    self.img.px[key] = table[index]


def shadow_mask(placements, soft, footprints, canopies, seed):
    """Sombra de cada objeto, para baixo e à direita. `canopies`: meia copa dos objetos com sombra de folhas."""
    rng = random.Random(seed + 7)
    mask = set()

    def ellipse(cx, cy, rx, ry, rim=0.0):
        for y in range(max(0, int(cy - ry) - 1), min(HEIGHT, int(cy + ry) + 2)):
            for x in range(max(0, int(cx - rx) - 1), min(WIDTH, int(cx + rx) + 2)):
                d = math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry)
                if d <= 1 - rim or (d <= 1 and (x + y) % 2 == 0):
                    mask.add(y * WIDTH + x)

    for frame, x, y in placements:
        rx, ry = footprints[frame]
        spread = canopies.get(frame)
        if spread is None:
            ellipse(x + rx * 0.26, y - ry * 0.18, rx * 1.12, ry * 0.72, rim=0.22)
            continue
        cx, cy = x + spread * 0.34, y + 1
        ellipse(cx, cy, spread * 0.76, spread * 0.29, rim=0.12)
        for _ in range(int(spread * 0.8)):
            a, r = rng.uniform(0, math.tau), rng.uniform(0.82, 1.18)
            ellipse(cx + math.cos(a) * spread * 0.76 * r, cy + math.sin(a) * spread * 0.31 * r,
                    rng.uniform(3, 7), rng.uniform(2, 4))
    for _, x, y in soft:
        ellipse(x + 4, y - 1, 12, 4, rim=0.45)
    for key in list(mask):
        x, y = key % WIDTH, key // WIDTH
        if hash2(x // 5, y // 3, seed) > 0.955 and (key - 4 * WIDTH) in mask and (key + 4 * WIDTH) in mask:
            mask.discard(key)
    return mask


def obstacles(placements, footprints):
    return [(x, y - round(footprints[f][1] * 0.6), *footprints[f]) for f, x, y in placements]


def check_layout(route, spawns, solid, placements, soft, frames):
    problems = []
    for frame, _, _ in soft:
        if not frame.startswith(SOFT_PREFIXES):
            problems.append(f"enfeite com nome de sólido: {frame}")
    problems.extend(f"objeto fora do mapa: {p}" for p in (*placements, *soft)
                    if not (0 <= p[1] <= WIDTH and 0 <= p[2] <= HEIGHT))
    hx, hy = CLEAR_HALF
    for cx, cy in route:
        for o in solid:
            gap = distance_to_ellipse((cx, cy), o)
            nx, ny = max(cx - hx, min(cx + hx, o[0])), max(cy - hy, min(cy + hy, o[1]))
            if gap < ROUTE_CLEARANCE or ((nx - o[0]) / o[2]) ** 2 + ((ny - o[1]) / o[3]) ** 2 <= 1:
                problems.append(f"clareira {(cx, cy)}: obstáculo {o} a {gap:.0f}px")
        # Nada na frente dos atores pode encobrir a área de luta.
        for frame, x, y in placements:
            half, tall = frames[frame].w / 2, frames[frame].h
            if y > cy - 80 and x + half > cx - 150 and x - half < cx + 150 and y - tall < cy + 80:
                problems.append(f"clareira {(cx, cy)}: {frame} em {(x, y)} encobre a luta")
        # Surgimentos dos quatro lados de cada clareira.
        sides = {int(((math.degrees(math.atan2(y - cy, x - cx)) + 45) % 360) // 90)
                 for x, y in spawns if math.hypot(x - cx, y - cy) <= 440}
        if len(sides) < 4:
            problems.append(f"clareira {(cx, cy)}: surgimentos só nos lados {sorted(sides)} (0 leste, 1 sul, 2 oeste, 3 norte)")
    if len(spawns) < 12:
        problems.append("menos de 12 surgimentos")
    for x, y in spawns:
        if not (0 <= x <= WIDTH and 0 <= y <= HEIGHT) or min(distance_to_ellipse((x, y), o) for o in solid) < SPAWN_MARGIN:
            problems.append(f"surgimento {(x, y)} fora do mapa ou junto de obstáculo")
    for i, start in enumerate(route):
        end = route[(i + 1) % len(route)]
        for k in range(61):
            point = tuple(start[a] + (end[a] - start[a]) * k / 60 for a in (0, 1))
            hit = next((o for o in solid if distance_to_ellipse(point, o) < 16), None)
            if hit:
                problems.append(f"trecho {start}-{end}: obstáculo {hit} em {tuple(map(round, point))}")
                break
    if problems:
        raise SystemExit("layout inválido:\n" + "\n".join(problems))


def typescript(spec, names, boxes, placed, solid):
    def points(items):
        rows = [", ".join(f"{{ x: {x}, y: {y} }}" for x, y in items[i:i + 4]) for i in range(0, len(items), 4)]
        return "".join(f"    {row},\n" for row in rows)

    frame_rows = "".join(
        f'    "{n}": {{ x: {boxes[n][0]}, y: {boxes[n][1]}, width: {boxes[n][2]}, height: {boxes[n][3]} }},\n'
        for n in names)
    placement_rows = "".join(f'    {{ frame: "{f}", x: {x}, y: {y} }},\n' for f, x, y in placed)
    obstacle_rows = "".join(f"    {{ x: {x}, y: {y}, rx: {rx}, ry: {ry} }},\n" for x, y, rx, ry in solid)
    return f'''// Gerado por docs/arte/geradores/campos/{spec["generator"]}. Não editar à mão: altere o gerador e rode de novo.
import ground from "../../assets/combat/fields/{spec["id"]}/ground.png";
import props from "../../assets/combat/fields/{spec["id"]}/props.png";
import type {{ FieldMap }} from "../field-map.js";

/**
 * {spec["title"]}. `x` e `y` de cada objeto são o centro da base: o quadro é desenhado com o meio da borda inferior
 * nesse ponto (origem 0,5 × 1) e ordenado em profundidade por `y`.
 */
export const {spec["export"]}: FieldMap = {{
  id: "{spec["id"]}",
  width: {WIDTH},
  height: {HEIGHT},
  ground,
  props,
  propFrames: {{
{frame_rows}  }},
  placements: [
{placement_rows}  ],
  obstacles: [
{obstacle_rows}  ],
  route: [
{points(spec["route"])}  ],
  spawns: [
{points(spec["spawns"])}  ],
}};
'''


def write(spec, frames, placements, soft, footprints, build_ground):
    solid = obstacles(placements, footprints)
    check_layout(spec["route"], spec["spawns"], solid, placements, soft, frames)
    unused = sorted(set(frames) - {f for f, _, _ in (*placements, *soft)})
    if unused:
        raise SystemExit(f"quadros sem uso: {unused}")
    atlas, boxes = build_atlas(frames, width=768)
    ground = build_ground(solid)
    placed = sorted((*placements, *soft), key=lambda p: (p[2], p[1]))
    assets = ROOT / "apps/web/src/assets/combat/fields" / spec["id"]
    map_ts = ROOT / "apps/web/src/field/maps" / f'{spec["id"]}.ts'
    assets.mkdir(parents=True, exist_ok=True)
    ground.save(assets / "ground.png", transparent=False)
    atlas.save(assets / "props.png", transparent=True)
    map_ts.write_text(typescript(spec, list(frames), boxes, placed, solid), encoding="utf-8")
    print(f'{spec["id"]}: ground {ground.w}x{ground.h}, props {atlas.w}x{atlas.h}, {len(frames)} quadros, '
          f"{len(placed)} objetos, {len(solid)} obstáculos, {len(PALETTE)} cores")
