"""Ferramentas comuns aos mapas do leste de Eldoria (Vale das Brumas, Clareira do Carvalho Oco e Covil das Presas).

Usa `pixel.py` e `props.py` sem alterá-los. Cada mapa roda em um processo próprio, com a paleta própria.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pixel import PALETTE, Image, color_rgb, pick, value_noise  # noqa: E402

ROOT = Path(__file__).resolve().parents[4]

# --- cor ---------------------------------------------------------------------


def tone(rgb):
    """Índice da cor, arredondada para juntar variantes próximas; com a paleta cheia, a mais parecida."""
    rgb = tuple(max(0, min(255, int(v) // 3 * 3 + 1)) for v in rgb)
    if len(PALETTE) < 256 or rgb in PALETTE:
        return color_rgb(rgb)
    return min(range(1, len(PALETTE)), key=lambda i: sum((a - b) ** 2 for a, b in zip(PALETTE[i], rgb)))


def remap(img, keys, change):
    """Troca a cor dos pixels `keys` por `change(rgb)`, uma variante por cor de origem."""
    table = {}
    for key in keys:
        index = img.px[key]
        if index not in table:
            table[index] = tone(change(PALETTE[index]))
        img.px[key] = table[index]


def mix(rgb, other, amount):
    return tuple(a + (b - a) * amount for a, b in zip(rgb, other))


def catmull(points, step=5.0):
    """Curva suave que passa pelos pontos, amostrada a cada `step` px."""
    out = []
    ext = (points[0], *points, points[-1])
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        count = max(2, int(math.dist(p1, p2) / step))
        for k in range(count):
            t = k / count
            out.append(tuple(
                0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t
                       + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t)
                for a in (0, 1)))
    out.append(points[-1])
    return out


def calm_distance(x, y, calm):
    return min((math.hypot(x - cx, (y - cy) * 1.3) for cx, cy in calm), default=1e9)


# --- chão --------------------------------------------------------------------


def base_layer(width, height, colors, seed, middle, edge_fall=2.6, edge_reach=190):
    """Manchas calmas de poucos tons; `middle` é o nível médio na rampa. Devolve a imagem e os níveis."""
    img = Image(width, height)
    levels = bytearray(width * height)
    top = len(colors) - 2
    for y in range(height):
        for x in range(width):
            big = value_noise(x / 210, y / 150, seed + 1)
            mid = value_noise(x / 64, y / 44, seed + 2)
            fine = value_noise(x / 11, y / 7, seed + 3)
            v = middle + 0.5 + (big - 0.5) * 2.2 + (mid - 0.5) * 1.1 + (fine - 0.5) * 0.45
            edge = min(x, y * 1.3, width - 1 - x, (height - 1 - y) * 1.3)
            if edge < edge_reach:
                v -= (1 - edge / edge_reach) ** 1.4 * edge_fall
            level = max(1, min(top, int(v)))
            levels[y * width + x] = level
            img.px[y * width + x] = colors[level]
    return img, levels


TUFTS = (
    ("h...h.", ".l..l.", ".ml.lm", "..mmd.", "..dd.."),
    ("..h..", "h.l.h", ".lml.", ".dmd."),
    ("h..h", "l.l.", ".md."),
    ("l.l", ".m.", ".d."),
    (".h...h.", "..l.hl.", "h.ml.m.", ".lmmlm.", "..dddd."),
    ("l..", ".l.", "dm."),
    ("..l", ".l.", ".md"),
)


def tuft(img, rng, x, y, colors, level, kind=None):
    rows = TUFTS[rng.randrange(len(TUFTS)) if kind is None else kind]
    tones = {"d": pick(colors, level - 2), "m": pick(colors, level - 1),
             "l": pick(colors, level + 1), "h": pick(colors, level + 2)}
    img.stamp(rows, int(x), int(y), tones)


def turf(img, levels, colors, rng, calm, seed, clumps=200):
    """Capins sobre a relva, ralos onde há luta."""
    w, h = img.w, img.h
    for gy in range(0, h, 6):
        for gx in range(0, w, 7):
            if rng.random() < 0.28:
                x, y = gx + rng.randrange(7), gy + rng.randrange(6)
                level = levels[min(h - 1, y) * w + min(w - 1, x)]
                shade = pick(colors, level + rng.choice((-1, -1, 1)))
                img.set(x, y, shade)
                img.set(x, y + 1, shade)
    for gy in range(0, h, 11):
        for gx in range(0, w, 13):
            x, y = gx + rng.randrange(12), gy + rng.randrange(10)
            chance = 0.07 + max(0.0, value_noise(x / 80, y / 60, seed + 9) - 0.36) * 1.3
            if calm_distance(x, y, calm) < 160:
                chance *= 0.4
            if rng.random() < chance and x < w and y < h:
                tuft(img, rng, x, y, colors, levels[y * w + x])
    seams = [(x, y) for y in range(2, h - 6) for x in range(2, w - 6) if levels[y * w + x] != levels[(y + 1) * w + x]]
    for x, y in rng.sample(seams, len(seams) // 24):
        tuft(img, rng, x - 2, y - 2, colors, levels[y * w + x], rng.choice((2, 3, 5, 6)))
    placed = 0
    while placed < clumps:
        x, y = rng.randrange(8, w - 20), rng.randrange(8, h - 20)
        if calm_distance(x, y, calm) < 140:
            continue
        placed += 1
        level = levels[y * w + x]
        for dx, dy in sorted(((rng.randrange(-9, 10), rng.randrange(-5, 6)) for _ in range(rng.randrange(3, 7))),
                             key=lambda p: p[1]):
            tuft(img, rng, x + dx, y + dy, colors, level - (1 if rng.random() < 0.3 else 0), rng.choice((0, 1, 2, 4)))


def patch(img, cx, cy, rx, ry, seed, tones, ragged=0.7):
    """Mancha irregular de solo: `tones` = (escuro, médio, claro)."""
    for y in range(max(0, int(cy - ry * 1.6)), min(img.h, int(cy + ry * 1.6))):
        for x in range(max(0, int(cx - rx * 1.6)), min(img.w, int(cx + rx * 1.6))):
            d = math.hypot((x - cx) / rx, (y - cy) / ry) + (value_noise(x / 19, y / 13, seed) - 0.5) * ragged \
                + (value_noise(x / 5, y / 4, seed + 1) - 0.5) * 0.18
            if d < 1.0:
                grain = value_noise(x / 15, y / 10, seed + 2)
                level = 2 if grain > 0.63 else 0 if grain < 0.32 else 1
                if d > 0.86:
                    level = 0
                img.px[y * img.w + x] = tones[level]


def trail(img, points, half, seed, tones, edge_tone=None):
    """Trilha de borda irregular. `tones` = (borda, escuro, médio, claro)."""
    near = {}
    for sx, sy in catmull(points):
        width = half * (0.8 + 0.45 * value_noise(sx / 90, sy / 90, seed))
        reach = int(width + 16)
        for y in range(max(0, int(sy) - reach), min(img.h, int(sy) + reach)):
            for x in range(max(0, int(sx) - reach), min(img.w, int(sx) + reach)):
                d = math.hypot(x - sx, (y - sy) * 1.18) - width
                key = y * img.w + x
                if d < 12 and d < near.get(key, 99):
                    near[key] = d
    for key, distance in near.items():
        x, y = key % img.w, key // img.w
        d = distance + (value_noise(x / 19, y / 14, seed + 1) - 0.5) * 17 + (value_noise(x / 5, y / 4, seed + 2) - 0.5) * 6
        grain = value_noise(x / 26, y / 17, seed + 3) + (value_noise(x / 7, y / 5, seed + 4) - 0.5) * 0.45
        if d < -8:
            img.px[key] = tones[3] if grain > 0.66 else tones[1] if grain < 0.33 else tones[2]
        elif d < 0:
            img.px[key] = tones[1] if grain > 0.45 else tones[0]
        elif d < 6 and value_noise(x / 4.5, y / 3.5, seed + 5) > 0.5 + d * 0.045 and edge_tone:
            img.px[key] = edge_tone


def flagstone(img, rng, cx, cy, rx, ry, stone, soil):
    """Laje gasta, meio enterrada."""
    points = []
    for i in range(7):
        a = math.tau * i / 7 + rng.uniform(-0.25, 0.25)
        r = rng.uniform(0.82, 1.12)
        points.append((cx + math.cos(a) * rx * r, cy + math.sin(a) * ry * r))
    img.poly([(x, y + 2.5) for x, y in points], soil)
    img.poly(points, stone[2])
    img.poly([(cx + (x - cx) * 0.78 - 1, cy + (y - cy) * 0.74 - 1) for x, y in points], stone[3])
    top = sorted(sorted(points, key=lambda p: p[1])[:3])
    for (x0, y0), (x1, y1) in zip(top, top[1:]):
        img.line(x0 + 1, y0 + 1, x1 - 1, y1 + 1, stone[4])
    if rng.random() < 0.5:
        x, y = cx + rng.uniform(-3, 3), cy - ry * 0.4
        for _ in range(int(ry)):
            img.set(int(x), int(y), stone[1])
            x += rng.choice((0, 1))
            y += 1


PEBBLES = ((".ll.", "lmmd", ".dd."), (".lll..", "lmmmmd", "mmmmdd", ".dddd."), ("lm", "dd"))


def pebble(img, x, y, kind, light, mid, dark):
    img.stamp(PEBBLES[kind], int(x), int(y), {"l": light, "m": mid, "d": dark})


# --- objetos -----------------------------------------------------------------


def canvas(width=240, height=220):
    """Tela de desenho com o centro da base em (x, base)."""
    return Image(width, height), width // 2, height - 16


def outline(img, dark):
    marks = []
    for y in range(img.h):
        for x in range(img.w):
            if img.get(x, y):
                continue
            if img.get(x, y - 1) or img.get(x - 1, y) or img.get(x + 1, y) or img.get(x, y + 1):
                marks.append((x, y))
    for x, y in marks:
        img.set(x, y, dark)


def framed(img, anchor_x, dark):
    """Contorna e recorta mantendo o centro da base no meio da borda inferior."""
    outline(img, dark)
    left, top, right, bottom = img.bbox()
    half = max(anchor_x - left, right - anchor_x)
    out = Image(half * 2, bottom - top)
    out.paste(img, half - anchor_x, -top)
    return out


def layered(img, dark, draw):
    """Desenha uma parte com contorno próprio sobre o que já existe."""
    layer = Image(img.w, img.h)
    draw(layer)
    outline(layer, dark)
    img.paste(layer, 0, 0)


def rock_shape(img, cx, base, rx, height, rng, stone):
    """Pedra facetada: topo claro e faces sombreadas conforme a orientação. `stone` tem 7 tons."""
    cy = base - height * 0.45
    points = []
    for angle in (180, 214, 252, 292, 328, 0, 34, 82, 128):
        a = math.radians(angle + rng.uniform(-9, 9))
        r = rng.uniform(0.84, 1.1)
        points.append((cx + math.cos(a) * rx * r, min(base, cy + math.sin(a) * height * 0.56 * r)))
    peak = (cx - rx * rng.uniform(0.05, 0.3), cy - height * rng.uniform(0.02, 0.18))
    for i, a in enumerate(points):
        b = points[(i + 1) % len(points)]
        mx, my = (a[0] + b[0]) / 2 - peak[0], (a[1] + b[1]) / 2 - peak[1]
        length = math.hypot(mx / rx, my / height) or 1
        light = (-0.55 * mx / rx - 0.83 * my / height) / length
        level = max(1, min(5, int(math.floor(3.1 + light * 2.1))))
        img.poly((peak, a, b), stone[level])
        if light > 0.45:
            img.line(a[0], a[1] + 1, b[0], b[1] + 1, stone[min(6, level + 1)])
    for i in (0, 2, 4):
        img.line(peak[0], peak[1], (points[i][0] + peak[0]) / 2, (points[i][1] + peak[1]) / 2, stone[4])
    for _ in range(3):
        x, y = cx + rng.uniform(-0.5, 0.6) * rx, cy + rng.uniform(-0.15, 0.3) * height
        for _ in range(int(rng.uniform(4, 9))):
            if img.get(int(x), int(y)):
                img.set(int(x), int(y), stone[1])
                img.set(int(x) + 1, int(y), stone[4])
            x += rng.choice((0, 1, 1))
            y += rng.choice((0, 1))


def moss(img, rng, cx, cy, rx, ry, amount, colors):
    for _ in range(amount):
        x = int(cx + rng.gauss(0, rx * 0.45))
        y = int(cy + rng.gauss(0, ry * 0.45))
        if img.get(x, y) and img.get(x, y - 1) and img.get(x, y + 2):
            shade = rng.choice((3, 4, 4, 5))
            img.stamp((".a.", "aab", ".b."), x - 1, y - 1, {"a": pick(colors, shade), "b": pick(colors, shade - 2)})


def blades(img, rng, x, base, width, height, count, colors):
    """Tufo de capim alto ou juncos."""
    order = sorted(((rng.uniform(-width / 2, width / 2), rng.uniform(-4, 0)) for _ in range(count)), key=lambda p: p[1])
    for dx, dy in order:
        length = height * rng.uniform(0.5, 1.0) * (1 - abs(dx) / width * 0.7)
        bend = dx / width * 1.3 + rng.uniform(-0.25, 0.25)
        level = rng.choice((2, 3, 3, 4))
        for k in range(int(length)):
            t = k / length
            px, py = int(x + dx + bend * k * t), int(base + dy - k)
            img.set(px, py, pick(colors, level - 1 + int(t * 3.4)))
            if t < 0.45:
                img.set(px + 1, py, pick(colors, level - 2))


# --- sombras -----------------------------------------------------------------


def shadow_ellipse(mask, width, height, cx, cy, rx, ry, rim=0.0):
    for y in range(max(0, int(cy - ry) - 1), min(height, int(cy + ry) + 2)):
        for x in range(max(0, int(cx - rx) - 1), min(width, int(cx + rx) + 2)):
            d = math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry)
            if d <= 1 - rim or (d <= 1 and (x + y) % 2 == 0):
                mask.add(y * width + x)


def ragged_shadow(mask, width, height, rng, cx, cy, rx, ry, pieces):
    """Sombra de copa: elipse com a borda recortada."""
    shadow_ellipse(mask, width, height, cx, cy, rx, ry, rim=0.12)
    for _ in range(pieces):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(0.82, 1.16)
        shadow_ellipse(mask, width, height, cx + math.cos(a) * rx * r, cy + math.sin(a) * ry * r * 1.05,
                       rng.uniform(3, 7), rng.uniform(2, 4))


# --- disposição --------------------------------------------------------------


def obstacle_of(x, y, footprint):
    rx, ry = footprint
    return (x, y - round(ry * 0.6), rx, ry)


def distance_to_ellipse(point, ellipse):
    cx, cy, rx, ry = ellipse
    px, py = point
    if ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1:
        return 0.0
    return min(math.hypot(px - cx - rx * math.cos(i / 90 * math.pi), py - cy - ry * math.sin(i / 90 * math.pi))
               for i in range(180))


def rect_blocked(point, half_w, half_h, ellipse):
    """A elipse invade o retângulo de luta em volta do ponto."""
    px, py = point
    cx, cy, rx, ry = ellipse
    nx = max(px - half_w, min(px + half_w, cx))
    ny = max(py - half_h, min(py + half_h, cy))
    return ((nx - cx) / rx) ** 2 + ((ny - cy) / ry) ** 2 <= 1


def check_layout(solid, route, spawns, size, free, circle=150, spawn_margin=20, per_anchor=12, spawn_range=480,
                 spawn_near=180):
    """Recusa o mapa com luta apertada, surgimento preso ou percurso cortado."""
    width, height = size
    problems = []
    for point in route:
        for o in solid:
            if rect_blocked(point, *free, o):
                problems.append(f"luta {point}: retângulo {free} invadido por {o}")
                break
        near = [o for o in solid if abs(o[0] - point[0]) < circle + o[2] and abs(o[1] - point[1]) < circle + o[3]]
        for o in near:
            if circle and distance_to_ellipse(point, o) < circle:
                problems.append(f"luta {point}: raio {circle} invadido por {o}")
                break
        close = [s for s in spawns if math.dist(s, point) < spawn_near]
        if close:
            problems.append(f"luta {point}: surgimentos em cima da luta {close}")
        around = [s for s in spawns if math.dist(s, point) <= spawn_range]
        sides = {(s[0] > point[0], s[1] > point[1]) for s in around}
        if len(around) < per_anchor or len(sides) < 4:
            problems.append(f"luta {point}: só {len(around)} surgimentos em {len(sides)} lados")
    for point in spawns:
        if not (16 <= point[0] <= width - 16 and 56 <= point[1] <= height - 16):
            problems.append(f"surgimento {point}: fora do mapa")
        for o in solid:
            if abs(o[0] - point[0]) < o[2] + 30 and abs(o[1] - point[1]) < o[3] + 30 \
                    and distance_to_ellipse(point, o) < spawn_margin:
                problems.append(f"surgimento {point}: junto de {o}")
                break
    for i, start in enumerate(route):
        end = route[(i + 1) % len(route)]
        for k in range(81):
            px, py = (start[a] + (end[a] - start[a]) * k / 80 for a in (0, 1))
            hit = next((o for o in solid if ((px - o[0]) / (o[2] + 12)) ** 2 + ((py - o[1]) / (o[3] + 12)) ** 2 < 1), None)
            if hit:
                problems.append(f"trecho {start}-{end}: {hit}")
                break
    if problems:
        raise SystemExit("layout inválido:\n" + "\n".join(problems))


# --- saída -------------------------------------------------------------------


def build_atlas(frames, width):
    """Empacota por prateleiras, do mais alto ao mais baixo."""
    boxes, x, y, shelf = {}, 1, 1, 0
    for name in sorted(frames, key=lambda n: (-frames[n].h, n)):
        frame = frames[name]
        if x + frame.w + 1 > width:
            x, y, shelf = 1, y + shelf + 2, 0
        boxes[name] = (x, y, frame.w, frame.h)
        x += frame.w + 2
        shelf = max(shelf, frame.h)
    atlas = Image(width, y + shelf + 1)
    for name, (bx, by, _, _) in boxes.items():
        atlas.paste(frames[name], bx, by)
    return atlas, boxes


def _typescript(map_id, export, doc, generator, size, names, boxes, placed, solid, route, spawns):
    def points(items):
        rows = [", ".join(f"{{ x: {x}, y: {y} }}" for x, y in items[i:i + 4]) for i in range(0, len(items), 4)]
        return "".join(f"    {row},\n" for row in rows)

    frame_rows = "".join(
        f'    "{n}": {{ x: {boxes[n][0]}, y: {boxes[n][1]}, width: {boxes[n][2]}, height: {boxes[n][3]} }},\n'
        for n in names)
    placement_rows = "".join(f'    {{ frame: "{f}", x: {x}, y: {y} }},\n' for f, x, y in placed)
    obstacle_rows = "".join(f"    {{ x: {x}, y: {y}, rx: {rx}, ry: {ry} }},\n" for x, y, rx, ry in solid)
    return f'''// Gerado por docs/arte/geradores/campos/{generator}. Não editar à mão: altere o gerador e rode de novo.
import ground from "../../assets/combat/fields/{map_id}/ground.png";
import props from "../../assets/combat/fields/{map_id}/props.png";
import type {{ FieldMap }} from "../field-map.js";

/** {doc} */
export const {export}: FieldMap = {{
  id: "{map_id}",
  width: {size[0]},
  height: {size[1]},
  ground,
  props,
  propFrames: {{
{frame_rows}  }},
  placements: [
{placement_rows}  ],
  obstacles: [
{obstacle_rows}  ],
  route: [
{points(route)}  ],
  spawns: [
{points(spawns)}  ],
}};
'''


def write_map(map_id, export, doc, generator, ground, frames, aliases, placed, solid, route, spawns, atlas_width=768):
    """`aliases`: nomes extras para um quadro (a cena usa nomes de mata para preencher além das bordas)."""
    assets = ROOT / f"apps/web/src/assets/combat/fields/{map_id}"
    target = ROOT / f"apps/web/src/field/maps/{map_id}.ts"
    atlas, boxes = build_atlas(frames, atlas_width)
    for name, source in aliases.items():
        boxes[name] = boxes[source]
    placed = sorted(placed, key=lambda p: (p[2], p[1]))
    assets.mkdir(parents=True, exist_ok=True)
    target.parent.mkdir(parents=True, exist_ok=True)
    ground.save(assets / "ground.png", transparent=False)
    atlas.save(assets / "props.png", transparent=True)
    target.write_text(_typescript(map_id, export, doc, generator, (ground.w, ground.h), [*frames, *aliases], boxes,
                                  placed, solid, route, spawns), encoding="utf-8")
    print(f"{map_id}: ground {ground.w}x{ground.h}, props {atlas.w}x{atlas.h}, {len(frames)} quadros, "
          f"{len(placed)} objetos, {len(solid)} obstáculos, {len(PALETTE)} cores")
