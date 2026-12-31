import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { greenFieldsMap as map } from "../apps/web/src/field/maps/green-fields.js";

const assets = new URL("../apps/web/src/assets/combat/fields/green-fields/", import.meta.url);

/** Cabeçalho e blocos de um PNG. */
function png(file: string): { width: number; height: number; colorType: number; chunks: Map<string, Buffer> } {
  const data = readFileSync(new URL(file, assets));
  const chunks = new Map<string, Buffer>();
  for (let offset = 8; offset < data.length; ) {
    const length = data.readUInt32BE(offset);
    chunks.set(data.toString("latin1", offset + 4, offset + 8), data.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), colorType: data.readUInt8(25), chunks };
}

/** Enfeites sem colisão; todo o resto é sólido. */
const soft = (frame: string): boolean => frame.startsWith("tallgrass") || frame.startsWith("flowers");

type Ellipse = (typeof map.obstacles)[number];
type Point = (typeof map.route)[number];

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

const inside = (p: Point): boolean => p.x >= 0 && p.x <= map.width && p.y >= 0 && p.y <= map.height;

test("o chão tem o tamanho do mapa e é opaco", () => {
  const ground = png("ground.png");
  expect([map.width, map.height]).toEqual([1536, 1024]);
  expect([ground.width, ground.height]).toEqual([map.width, map.height]);
  // Indexado (3) sem tRNS ou RGB (2): nenhum dos dois tem transparência.
  expect([2, 3]).toContain(ground.colorType);
  expect(ground.chunks.has("tRNS")).toBe(false);
});

test("o atlas dos objetos tem alfa binário e contém todos os quadros", () => {
  const atlas = png("props.png");
  expect(atlas.colorType).toBe(3);
  const alpha = [...(atlas.chunks.get("tRNS") ?? [])];
  expect(alpha.length).toBeGreaterThan(0);
  expect(alpha.every((value) => value === 0 || value === 255)).toBe(true);
  for (const [name, frame] of Object.entries(map.propFrames)) {
    expect(frame.width > 0 && frame.height > 0 && frame.x >= 0 && frame.y >= 0, name).toBe(true);
    expect(frame.x + frame.width, name).toBeLessThanOrEqual(atlas.width);
    expect(frame.y + frame.height, name).toBeLessThanOrEqual(atlas.height);
  }
});

test("todo objeto usa um quadro existente, fica no mapa e, se for sólido, tem obstáculo na base", () => {
  for (const prop of map.placements) {
    const label = `${prop.frame} em ${prop.x},${prop.y}`;
    expect(Object.hasOwn(map.propFrames, prop.frame), label).toBe(true);
    expect(inside(prop), label).toBe(true);
    if (!soft(prop.frame)) expect(map.obstacles.some((o) => contains(o, prop)), label).toBe(true);
  }
});

test("há clareiras suficientes, com raio livre para o trio e os monstros", () => {
  expect(map.route.length).toBeGreaterThanOrEqual(6);
  for (const point of map.route) {
    const label = `clareira ${point.x},${point.y}`;
    expect(point.x >= 150 && point.x <= map.width - 150 && point.y >= 100 && point.y <= map.height - 150, label).toBe(true);
    for (const obstacle of map.obstacles) expect(clearance(obstacle, point), label).toBeGreaterThanOrEqual(150);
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

test("os pontos de surgimento ficam no mapa e fora dos obstáculos", () => {
  expect(map.spawns.length).toBeGreaterThanOrEqual(12);
  for (const spawn of map.spawns) {
    const label = `surgimento ${spawn.x},${spawn.y}`;
    expect(inside(spawn), label).toBe(true);
    for (const obstacle of map.obstacles) expect(clearance(obstacle, spawn), label).toBeGreaterThanOrEqual(16);
  }
});
