import type { FieldMap, FieldPoint } from "./field-map.js";
import { type Bounds, groundOf, type Obstacle } from "./ground.js";

/** Geometria dos caminhos no chão do mapa. Só apresentação: sem relógio nem sorteio. */
export { clearance, insideObstacle, type Obstacle } from "./ground.js";

export function clampToMap(point: FieldPoint, map: Bounds, margin = 24): FieldPoint {
  return {
    x: Math.max(margin, Math.min(map.width - margin, point.x)),
    y: Math.max(margin + 40, Math.min(map.height - margin, point.y)),
  };
}

/** Caminho que contorna os obstáculos; reto quando não há nada no meio. */
export function findPath(from: FieldPoint, to: FieldPoint, obstacles: readonly Obstacle[], map: Bounds): FieldPoint[] {
  return groundOf(obstacles, map).path(from, to);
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

type View = "front" | "back";

/** Quanto o rumo precisa subir acima da horizontal para o ator ser visto de costas, em graus. */
const climbDegrees = 24;
/** Meia janela do rumo, em pixels: os trechos miúdos de um contorno não trocam a vista. */
const headingReach = 14;

/** Vista de quem anda ou olha na direção dada; `y` cresce para baixo. */
export function viewToward(dx: number, dy: number, degrees = climbDegrees): View {
  return -dy > Math.abs(dx) * Math.tan(degrees * Math.PI / 180) ? "back" : "front";
}

/** Vista de quem caminha pelo percurso na distância dada. Depende só do percurso, não do quadro anterior. */
export function headingView(path: Path, distance: number): View {
  const from = path.at(distance - headingReach), to = path.at(distance + headingReach);
  return viewToward(to.x - from.x, to.y - from.y);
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
