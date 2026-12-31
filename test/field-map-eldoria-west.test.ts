/**
 * Mapas da Orla do Bosque e do Matagal Sussurrante, com as mesmas conferências de `field-map.test.ts` (que não as
 * exporta) e as exigências próprias destes mapas: retângulo livre nas clareiras, surgimentos pelos quatro lados e os
 * quadros que a cena usa para preencher a mata além das bordas.
 */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { eldoriaOutskirtsMap } from "../apps/web/src/field/maps/eldoria-outskirts.js";
import { whisperingThicketMap } from "../apps/web/src/field/maps/whispering-thicket.js";

type Map = typeof eldoriaOutskirtsMap;
type Ellipse = Map["obstacles"][number];
type Point = Map["route"][number];

/** Cabeçalho e blocos de um PNG. */
function png(id: string, file: string): { width: number; height: number; colorType: number; chunks: globalThis.Map<string, Buffer> } {
  const data = readFileSync(new URL(`../apps/web/src/assets/combat/fields/${id}/${file}`, import.meta.url));
  const chunks = new globalThis.Map<string, Buffer>();
  for (let offset = 8; offset < data.length; ) {
    const length = data.readUInt32BE(offset);
    chunks.set(data.toString("latin1", offset + 4, offset + 8), data.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), colorType: data.readUInt8(25), chunks };
}

/** Enfeites sem colisão; todo o resto é sólido. */
const soft = (frame: string): boolean => frame.startsWith("tallgrass") || frame.startsWith("flowers");

/** Quadros que `field-world.ts` espalha além das bordas de cima e de baixo. */
const fillFrames = ["thicket-wide", "oak-great", "oak-broad", "pine-tall", "thicket-small", "oak-light"];

const contains = (o: Ellipse, p: Point): boolean => ((p.x - o.x) / o.rx) ** 2 + ((p.y - o.y) / o.ry) ** 2 <= 1;

/** Distância do ponto à borda da elipse, por amostragem; zero quando o ponto está dentro. */
function clearance(o: Ellipse, p: Point): number {
  if (contains(o, p)) return 0;
  let best = Number.POSITIVE_INFINITY;
  for (let step = 0; step < 180; step += 1) {
    const angle = (step / 90) * Math.PI;
    best = Math.min(best, Math.hypot(p.x - o.x - o.rx * Math.cos(angle), p.y - o.y - o.ry * Math.sin(angle)));
  }
  return best;
}

describe.each([
  ["eldoria-outskirts", eldoriaOutskirtsMap],
  ["whispering-thicket", whisperingThicketMap],
] as const)("%s", (id, map) => {
  const inside = (p: Point): boolean => p.x >= 0 && p.x <= map.width && p.y >= 0 && p.y <= map.height;

  test("o chão tem o tamanho do mapa e é opaco", () => {
    expect(map.id).toBe(id);
    const ground = png(id, "ground.png");
    expect([map.width, map.height]).toEqual([1536, 1024]);
    expect([ground.width, ground.height]).toEqual([map.width, map.height]);
    // Indexado (3) sem tRNS ou RGB (2): nenhum dos dois tem transparência.
    expect([2, 3]).toContain(ground.colorType);
    expect(ground.chunks.has("tRNS")).toBe(false);
  });

  test("o atlas dos objetos tem alfa binário e contém todos os quadros", () => {
    const atlas = png(id, "props.png");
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

  test("há clareiras suficientes, com espaço livre para o trio e os monstros", () => {
    expect(map.route.length).toBeGreaterThanOrEqual(6);
    for (const point of map.route) {
      const label = `clareira ${point.x},${point.y}`;
      expect(point.x >= 170 && point.x <= map.width - 170 && point.y >= 110 && point.y <= map.height - 150, label).toBe(true);
      for (const obstacle of map.obstacles) {
        expect(clearance(obstacle, point), label).toBeGreaterThanOrEqual(150);
        // O ponto do retângulo de 340 × 220 mais próximo do obstáculo fica fora dele.
        const nearest = {
          x: Math.max(point.x - 170, Math.min(point.x + 170, obstacle.x)),
          y: Math.max(point.y - 110, Math.min(point.y + 110, obstacle.y)),
        };
        expect(contains(obstacle, nearest), label).toBe(false);
      }
    }
  });

  test("nenhum objeto na frente dos atores encobre a área de luta", () => {
    for (const point of map.route) {
      // Enfeites são baixos e não entram na conta.
      for (const prop of map.placements.filter(({ frame }) => !soft(frame))) {
        const size = map.propFrames[prop.frame];
        const hides = size !== undefined && prop.y > point.y - 80 && prop.x + size.width / 2 > point.x - 150 &&
          prop.x - size.width / 2 < point.x + 150 && prop.y - size.height < point.y + 80;
        expect(hides, `${prop.frame} em ${prop.x},${prop.y} junto de ${point.x},${point.y}`).toBe(false);
      }
    }
  });

  test("o percurso entre clareiras não atravessa obstáculos", () => {
    map.route.forEach((start, index) => {
      const end = map.route[(index + 1) % map.route.length] ?? start;
      for (let step = 0; step <= 40; step += 1) {
        const point = { x: start.x + ((end.x - start.x) * step) / 40, y: start.y + ((end.y - start.y) * step) / 40 };
        expect(map.obstacles.some((o) => contains(o, point)), `${point.x},${point.y}`).toBe(false);
      }
    });
  });

  test("os pontos de surgimento ficam no mapa, fora dos obstáculos e em volta de cada clareira", () => {
    expect(map.spawns.length).toBeGreaterThanOrEqual(12);
    for (const spawn of map.spawns) {
      const label = `surgimento ${spawn.x},${spawn.y}`;
      expect(inside(spawn), label).toBe(true);
      for (const obstacle of map.obstacles) expect(clearance(obstacle, spawn), label).toBeGreaterThanOrEqual(16);
    }
    for (const point of map.route) {
      const sides = new Set(map.spawns
        .filter((spawn) => Math.hypot(spawn.x - point.x, spawn.y - point.y) <= 440)
        .map((spawn) => Math.floor((((Math.atan2(spawn.y - point.y, spawn.x - point.x) * 180) / Math.PI + 405) % 360) / 90)));
      expect(sides.size, `clareira ${point.x},${point.y}`).toBe(4);
    }
  });
});
