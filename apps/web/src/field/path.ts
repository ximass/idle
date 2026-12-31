import type { FieldMap, FieldPoint } from "./field-map.js";

/** Geometria dos caminhos no chão do mapa. Só apresentação: sem relógio nem sorteio. */
export type Obstacle = FieldMap["obstacles"][number];

/** Folga, em pixels, entre os pés de um ator e a borda do obstáculo. */
export const clearance = 12;

export function insideObstacle(point: FieldPoint, obstacles: readonly Obstacle[], pad = clearance): Obstacle | undefined {
  return obstacles.find(({ x, y, rx, ry }) => ((point.x - x) / (rx + pad)) ** 2 + ((point.y - y) / (ry + pad)) ** 2 < 1);
}

/** Ponto mais próximo do segmento ao centro da elipse, no espaço em que ela é um círculo de raio 1. */
function crossing(a: FieldPoint, b: FieldPoint, o: Obstacle, pad: number): number | undefined {
  const rx = o.rx + pad, ry = o.ry + pad;
  const ax = (a.x - o.x) / rx, ay = (a.y - o.y) / ry;
  const dx = (b.x - a.x) / rx, dy = (b.y - a.y) / ry;
  const length = dx * dx + dy * dy;
  if (!length) return undefined;
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length));
  return Math.hypot(ax + dx * t, ay + dy * t) < 0.999 ? t : undefined;
}

type Bounds = { readonly width: number; readonly height: number };

export function clampToMap(point: FieldPoint, map: Bounds, margin = 24): FieldPoint {
  return {
    x: Math.max(margin, Math.min(map.width - margin, point.x)),
    y: Math.max(margin + 40, Math.min(map.height - margin, point.y)),
  };
}

/**
 * Contorna as elipses no caminho reto: insere um desvio ao lado do primeiro obstáculo cruzado e repete
 * nas duas metades. A profundidade limitada garante término mesmo com obstáculos encostados.
 */
export function findPath(from: FieldPoint, to: FieldPoint, obstacles: readonly Obstacle[], map: Bounds, depth = 0): FieldPoint[] {
  if (depth >= 4) return [from, to];
  let first: { obstacle: Obstacle; t: number } | undefined;
  for (const obstacle of obstacles) {
    // Quem começa ou termina colado no obstáculo não tem como contorná-lo.
    if (insideObstacle(from, [obstacle]) || insideObstacle(to, [obstacle])) continue;
    const t = crossing(from, to, obstacle, clearance);
    if (t !== undefined && (!first || t < first.t)) first = { obstacle, t };
  }
  if (!first) return [from, to];
  const { obstacle } = first;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  // Normal ao percurso, apontada para o lado em que a reta já passa mais longe do centro.
  let nx = -(to.y - from.y) / length, ny = (to.x - from.x) / length;
  const side = (from.x - obstacle.x) * nx + (from.y - obstacle.y) * ny;
  if (side < 0 || (side === 0 && ny < 0)) { nx = -nx; ny = -ny; }
  const around = (sign: number) => {
    const ux = nx * sign, uy = ny * sign;
    const reach = 1.3 / Math.hypot(ux / (obstacle.rx + clearance), uy / (obstacle.ry + clearance));
    return { x: obstacle.x + ux * reach, y: obstacle.y + uy * reach };
  };
  let corner = around(1);
  const clamped = clampToMap(corner, map);
  if (clamped.x !== corner.x || clamped.y !== corner.y) corner = clampToMap(around(-1), map);
  const head = findPath(from, corner, obstacles, map, depth + 1);
  const tail = findPath(corner, to, obstacles, map, depth + 1);
  return [...head, ...tail.slice(1)];
}

export interface PathPosition extends FieldPoint {
  /** Direção horizontal do trecho: 1 para a direita, -1 para a esquerda. */
  readonly facing: 1 | -1;
}

export interface Path {
  readonly points: readonly FieldPoint[];
  readonly length: number;
  at(distance: number): PathPosition;
}

/** Percurso medido em pixels. Com `loop`, a distância dá voltas; senão, fica presa às pontas. */
export function makePath(points: readonly FieldPoint[], loop = false): Path {
  const marks: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as FieldPoint, b = points[i] as FieldPoint;
    marks.push((marks[i - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = marks.at(-1) ?? 0;
  const at = (distance: number): PathPosition => {
    const origin = points[0] ?? { x: 0, y: 0 };
    if (!length) return { x: origin.x, y: origin.y, facing: 1 };
    const d = loop ? ((distance % length) + length) % length : Math.max(0, Math.min(length, distance));
    let i = 1;
    while (i < marks.length - 1 && (marks[i] as number) < d) i++;
    const a = points[i - 1] as FieldPoint, b = points[i] as FieldPoint;
    const span = (marks[i] as number) - (marks[i - 1] as number);
    const p = span ? (d - (marks[i - 1] as number)) / span : 0;
    // Num trecho quase vertical, conserva o último rumo horizontal em vez de espelhar o ator a cada passo.
    let facing: 1 | -1 = 1;
    for (let j = i; j > 0; j--) {
      const dx = (points[j] as FieldPoint).x - (points[j - 1] as FieldPoint).x;
      if (Math.abs(dx) > 4) { facing = dx > 0 ? 1 : -1; break; }
    }
    return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, facing };
  };
  return { points, length, at };
}

/** Circuito fechado pelas clareiras de `route`, contornando os obstáculos, e a distância de cada uma no percurso. */
export function routeCircuit(map: FieldMap): { readonly loop: Path; readonly stops: readonly number[] } {
  const route = map.route.length ? map.route : [{ x: map.width / 2, y: map.height / 2 }];
  const points: FieldPoint[] = [route[0] as FieldPoint];
  const stops: number[] = [];
  let travelled = 0;
  for (let i = 0; i < route.length; i++) {
    stops.push(travelled);
    const leg = findPath(route[i] as FieldPoint, route[(i + 1) % route.length] as FieldPoint, map.obstacles, map);
    travelled += makePath(leg).length;
    points.push(...leg.slice(1));
  }
  return { loop: makePath(points, true), stops };
}

export function routeLoop(map: FieldMap): Path {
  return routeCircuit(map).loop;
}
