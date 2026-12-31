import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { FieldMap, FieldPoint } from "../apps/web/src/field/field-map.js";
import { fangDenMap } from "../apps/web/src/field/maps/fang-den.js";
import { hollowOakClearingMap } from "../apps/web/src/field/maps/hollow-oak-clearing.js";
import { mistHollowMap } from "../apps/web/src/field/maps/mist-hollow.js";
import { findPath, insideObstacle, makePath } from "../apps/web/src/field/path.js";

/**
 * Mapas do leste de Eldoria. Mesmas verificações de `field-map.test.ts`, com o espaço de luta de cada lugar e as
 * salas do Covil das Presas.
 */
interface Expected {
  readonly map: FieldMap;
  readonly size: readonly [number, number];
  readonly anchors: readonly [number, number];
  /** Folga livre de cada lado da âncora, na horizontal e na vertical. */
  readonly room: { readonly x: number; readonly y: number };
}

const expected: readonly Expected[] = [
  { map: mistHollowMap, size: [1536, 1024], anchors: [6, 6], room: { x: 170, y: 110 } },
  // O chefe é grande: a clareira reserva bem mais que o mínimo.
  { map: hollowOakClearingMap, size: [1536, 1024], anchors: [2, 4], room: { x: 240, y: 170 } },
  // Trio e até seis inimigos.
  { map: fangDenMap, size: [2048, 1024], anchors: [4, 4], room: { x: 220, y: 130 } },
];

/** Nomes que `FieldWorld.fill` usa além das bordas; um nome ausente deixaria a faixa lisa. */
const fillFrames = ["thicket-wide", "oak-great", "oak-broad", "pine-tall", "thicket-small", "oak-light"];

/** Cabeçalho e blocos de um PNG. */
function png(id: string, file: string): { width: number; height: number; colorType: number; chunks: Map<string, Buffer> } {
  const data = readFileSync(new URL(`../apps/web/src/assets/combat/fields/${id}/${file}`, import.meta.url));
  const chunks = new Map<string, Buffer>();
  for (let offset = 8; offset < data.length; ) {
    const length = data.readUInt32BE(offset);
    chunks.set(data.toString("latin1", offset + 4, offset + 8), data.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), colorType: data.readUInt8(25), chunks };
}

/** Enfeites sem colisão; todo o resto é sólido. */
const soft = (frame: string): boolean =>
  frame.startsWith("tallgrass") || frame.startsWith("flowers") || frame.startsWith("soft-");

type Ellipse = FieldMap["obstacles"][number];

const contains = (o: Ellipse, p: FieldPoint): boolean => ((p.x - o.x) / o.rx) ** 2 + ((p.y - o.y) / o.ry) ** 2 <= 1;

/** Distância do ponto à borda da elipse, por amostragem; zero quando o ponto está dentro. */
function clearance(o: Ellipse, p: FieldPoint): number {
  if (contains(o, p)) return 0;
  let best = Number.POSITIVE_INFINITY;
  for (let step = 0; step < 180; step += 1) {
    const angle = (step / 90) * Math.PI;
    best = Math.min(best, Math.hypot(p.x - o.x - o.rx * Math.cos(angle), p.y - o.y - o.ry * Math.sin(angle)));
  }
  return best;
}

/** A elipse invade o retângulo de luta em volta da âncora. */
function invades(o: Ellipse, anchor: FieldPoint, room: Expected["room"]): boolean {
  const x = Math.max(anchor.x - room.x, Math.min(anchor.x + room.x, o.x));
  const y = Math.max(anchor.y - room.y, Math.min(anchor.y + room.y, o.y));
  return contains(o, { x, y });
}

/** Linha reta sem obstáculo: o inimigo sai do surgimento e chega à âncora sem atravessar rocha ou objeto. */
function sees(map: FieldMap, from: FieldPoint, to: FieldPoint): boolean {
  for (let step = 0; step <= 100; step += 1) {
    const point = { x: from.x + ((to.x - from.x) * step) / 100, y: from.y + ((to.y - from.y) * step) / 100 };
    if (map.obstacles.some((o) => contains(o, point))) return false;
  }
  return true;
}

describe.each(expected)("mapa $map.id", ({ map, size, anchors, room }) => {
  const inside = (p: FieldPoint): boolean => p.x >= 0 && p.x <= map.width && p.y >= 0 && p.y <= map.height;

  test("o chão tem o tamanho do mapa e é opaco", () => {
    const ground = png(map.id, "ground.png");
    expect([map.width, map.height]).toEqual(size);
    expect([ground.width, ground.height]).toEqual([map.width, map.height]);
    expect([2, 3]).toContain(ground.colorType);
    expect(ground.chunks.has("tRNS")).toBe(false);
  });

  test("o atlas dos objetos tem alfa binário, contém todos os quadros e os de preenchimento das bordas", () => {
    const atlas = png(map.id, "props.png");
    expect(atlas.colorType).toBe(3);
    const alpha = [...(atlas.chunks.get("tRNS") ?? [])];
    expect(alpha.length).toBeGreaterThan(0);
    expect(alpha.every((value) => value === 0 || value === 255)).toBe(true);
    for (const [name, frame] of Object.entries(map.propFrames)) {
      expect(frame.width > 0 && frame.height > 0 && frame.x >= 0 && frame.y >= 0, name).toBe(true);
      expect(frame.x + frame.width, name).toBeLessThanOrEqual(atlas.width);
      expect(frame.y + frame.height, name).toBeLessThanOrEqual(atlas.height);
    }
    for (const name of fillFrames) expect(Object.hasOwn(map.propFrames, name), name).toBe(true);
  });

  test("todo objeto usa um quadro existente, fica no mapa e, se for sólido, tem obstáculo na base", () => {
    for (const prop of map.placements) {
      const label = `${prop.frame} em ${prop.x},${prop.y}`;
      expect(Object.hasOwn(map.propFrames, prop.frame), label).toBe(true);
      expect(inside(prop), label).toBe(true);
      if (!soft(prop.frame)) expect(map.obstacles.some((o) => contains(o, prop)), label).toBe(true);
    }
  });

  test("cada lugar de luta tem o espaço livre pedido", () => {
    expect(map.route.length).toBeGreaterThanOrEqual(anchors[0]);
    expect(map.route.length).toBeLessThanOrEqual(anchors[1]);
    for (const point of map.route) {
      const label = `âncora ${point.x},${point.y}`;
      expect(point.x >= room.x && point.x <= map.width - room.x && point.y >= room.y && point.y <= map.height - room.y, label)
        .toBe(true);
      expect(map.obstacles.filter((o) => invades(o, point, room)), label).toEqual([]);
    }
  });

  test("o percurso entre âncoras não atravessa obstáculos", () => {
    map.route.forEach((start, index) => {
      const end = map.route[(index + 1) % map.route.length] ?? start;
      const path = makePath(findPath(start, end, map.obstacles, map));
      // Sem desvio: o desvio por elipses não garante passagem estreita.
      expect(path.length).toBeLessThanOrEqual(Math.hypot(end.x - start.x, end.y - start.y) + 1);
      for (let distance = 0; distance <= path.length; distance += 4) {
        const point = path.at(distance);
        expect(insideObstacle(point, map.obstacles, 0), `${point.x},${point.y}`).toBeUndefined();
      }
    });
  });

  test("os pontos de surgimento ficam no mapa e fora dos obstáculos", () => {
    expect(map.spawns.length).toBeGreaterThanOrEqual(12);
    for (const spawn of map.spawns) {
      const label = `surgimento ${spawn.x},${spawn.y}`;
      expect(inside(spawn), label).toBe(true);
      for (const obstacle of map.obstacles) expect(clearance(obstacle, spawn), label).toBeGreaterThanOrEqual(16);
    }
  });

  test("cada lugar de luta recebe inimigos de todos os lados, sem que surjam em cima do grupo", () => {
    for (const point of map.route) {
      const label = `âncora ${point.x},${point.y}`;
      for (const spawn of map.spawns) {
        expect(Math.hypot(spawn.x - point.x, spawn.y - point.y), label).toBeGreaterThanOrEqual(180);
      }
      const around = map.spawns.filter((spawn) => Math.hypot(spawn.x - point.x, spawn.y - point.y) <= 480);
      expect(around.length, label).toBeGreaterThanOrEqual(12);
      expect(new Set(around.map((spawn) => `${spawn.x > point.x},${spawn.y > point.y}`)).size, label).toBe(4);
    }
  });
});

describe("salas do Covil das Presas", () => {
  const map = fangDenMap;

  test("cada sala tem ao menos doze bocas próprias, sem rocha no caminho até a âncora", () => {
    for (const point of map.route) {
      const own = map.spawns.filter((spawn) => Math.hypot(spawn.x - point.x, spawn.y - point.y) <= 400 && sees(map, spawn, point));
      expect(own.length, `sala ${point.x},${point.y}`).toBeGreaterThanOrEqual(12);
    }
  });

  test("os surgimentos preferidos pela cena estão dentro da própria sala", () => {
    // `chooseSpawn` ordena pela distância ideal (cerca de 250 px) e evita os recém-usados.
    for (const point of map.route) {
      const preferred = [...map.spawns]
        .sort((a, b) => Math.abs(Math.hypot(a.x - point.x, a.y - point.y) - 250)
          - Math.abs(Math.hypot(b.x - point.x, b.y - point.y) - 250))
        .slice(0, 9);
      for (const spawn of preferred) expect(sees(map, spawn, point), `${spawn.x},${spawn.y}`).toBe(true);
    }
  });

  test("a sala do chefe, a última do percurso, é a maior", () => {
    // Raio livre típico: mediana da distância até o primeiro obstáculo em 72 direções, para não contar os túneis.
    const radius = (point: FieldPoint) => {
      const rays = Array.from({ length: 72 }, (_, index) => {
        const angle = (index / 72) * Math.PI * 2;
        let reach = 0;
        while (reach < 900) {
          const probe = { x: point.x + Math.cos(angle) * reach, y: point.y + Math.sin(angle) * reach };
          if (map.obstacles.some((o) => contains(o, probe))) break;
          reach += 4;
        }
        return reach;
      }).sort((a, b) => a - b);
      return rays[36] ?? 0;
    };
    const radii = map.route.map(radius);
    expect(radii[3]).toBeGreaterThan(Math.max(...radii.slice(0, 3)));
  });
});
