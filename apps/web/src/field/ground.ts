/**
 * Onde se pode pisar no mapa: uma grade tirada dos obstáculos, com a folga dos pés, reduzida à maior área contínua.
 * Rocha maciça, copas da borda e bolsões fechados ficam de fora mesmo sem elipse própria. Só apresentação.
 */
import type { FieldMap, FieldPoint } from "./field-map.js";

export type Obstacle = FieldMap["obstacles"][number];
export type Bounds = { readonly width: number; readonly height: number };

/** Folga, em pixels, entre os pés de um ator e a borda do obstáculo. */
export const clearance = 12;
/** Folga preferida na caminhada: cabe o corpo, não só os pés. Vale quando o desvio é curto. */
const roomyClearance = 26;
const roomyDetour = 1.35;
/** Folga mínima durante um golpe. */
const footing = 2;
const cell = 8;

export function insideObstacle(point: FieldPoint, obstacles: readonly Obstacle[], pad = clearance): Obstacle | undefined {
  return obstacles.find(({ x, y, rx, ry }) => ((point.x - x) / (rx + pad)) ** 2 + ((point.y - y) / (ry + pad)) ** 2 < 1);
}

/** O segmento cruza a elipse, vista no espaço em que ela é um círculo de raio 1. */
function crosses(a: FieldPoint, b: FieldPoint, o: Obstacle, pad: number): boolean {
  const rx = o.rx + pad, ry = o.ry + pad;
  const ax = (a.x - o.x) / rx, ay = (a.y - o.y) / ry;
  const dx = (b.x - a.x) / rx, dy = (b.y - a.y) / ry;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
  return Math.hypot(ax + dx * t, ay + dy * t) < 0.999;
}

export interface Ground {
  /** Dentro do mapa, longe dos obstáculos e ligado ao resto do chão. */
  free(point: FieldPoint): boolean;
  /** O próprio ponto, se livre; senão, o lugar livre mais próximo. */
  nearest(point: FieldPoint): FieldPoint;
  /**
   * Desvio curto para um golpe não pisar num objeto: empurra o ponto para fora da base, sem exigir a folga da
   * caminhada. Contínuo ao longo da investida.
   */
  aside(point: FieldPoint): FieldPoint;
  /** O trecho reto não encosta em obstáculo. */
  clear(from: FieldPoint, to: FieldPoint): boolean;
  /** Caminho pelo chão livre, com as pontas dadas. */
  path(from: FieldPoint, to: FieldPoint): FieldPoint[];
}

const grounds = new WeakMap<readonly Obstacle[], Ground>();

export function groundOf(obstacles: readonly Obstacle[], bounds: Bounds): Ground {
  const known = grounds.get(obstacles);
  if (known) return known;
  const strict = buildGround(obstacles, bounds, clearance);
  let roomy: Ground | undefined;
  const path = (from: FieldPoint, to: FieldPoint) => {
    const shortest = strict.path(from, to);
    roomy ??= buildGround(obstacles, bounds, roomyClearance);
    const wide = roomy.path(from, to);
    const safe = wide.every((point, i) => !i || strict.clear(wide[i - 1] as FieldPoint, point));
    return safe && lengthOf(wide) <= lengthOf(shortest) * roomyDetour ? wide : shortest;
  };
  const ground: Ground = { ...strict, path };
  grounds.set(obstacles, ground);
  return ground;
}

const lengthOf = (points: readonly FieldPoint[]) => points.reduce((sum, point, i) => {
  const before = points[i - 1] ?? point;
  return sum + Math.hypot(point.x - before.x, point.y - before.y);
}, 0);

function buildGround(obstacles: readonly Obstacle[], { width, height }: Bounds, pad: number): Ground {
  const columns = Math.ceil(width / cell), rows = Math.ceil(height / cell);
  const center = (index: number): FieldPoint => ({ x: (index % columns + 0.5) * cell, y: (Math.floor(index / columns) + 0.5) * cell });
  const within = ({ x, y }: FieldPoint) => x >= clearance && y >= clearance && x <= width - clearance && y <= height - clearance;
  // 0: bloqueado; 1: livre; depois, o número da área.
  const area = new Int32Array(columns * rows);
  for (let i = 0; i < area.length; i++) area[i] = within(center(i)) ? 1 : 0;
  for (const obstacle of obstacles) {
    const rx = obstacle.rx + pad, ry = obstacle.ry + pad;
    const right = Math.min(columns - 1, Math.floor((obstacle.x + rx) / cell)), bottom = Math.min(rows - 1, Math.floor((obstacle.y + ry) / cell));
    for (let row = Math.max(0, Math.floor((obstacle.y - ry) / cell)); row <= bottom; row++) {
      for (let column = Math.max(0, Math.floor((obstacle.x - rx) / cell)); column <= right; column++) {
        const index = row * columns + column;
        if (insideObstacle(center(index), [obstacle], pad)) area[index] = 0;
      }
    }
  }
  /** Vizinhos livres; na diagonal, só sem cortar a quina de um obstáculo. */
  const neighbours = (index: number, visit: (next: number, cost: number) => void) => {
    const column = index % columns, row = Math.floor(index / columns);
    const open = (dx: number, dy: number) => column + dx >= 0 && column + dx < columns && row + dy >= 0 && row + dy < rows
      && (area[index + dy * columns + dx] as number) > 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || !open(dx, dy) || (dx && dy && !(open(dx, 0) && open(0, dy)))) continue;
      visit(index + dy * columns + dx, dx && dy ? Math.SQRT2 : 1);
    }
  };
  let label = 1, main = 0, largest = 0;
  for (let start = 0; start < area.length; start++) {
    if (area[start] !== 1) continue;
    label++;
    const pending = [start];
    area[start] = label;
    let size = 0;
    for (let index = pending.pop(); index !== undefined; index = pending.pop()) {
      size++;
      neighbours(index, next => {
        if (area[next] !== 1) return;
        area[next] = label;
        pending.push(next);
      });
    }
    if (size > largest) { largest = size; main = label; }
  }
  const usable = (index: number) => main > 0 && area[index] === main;

  /** Célula utilizável mais próxima, em quadrados cada vez maiores; -1 sem nenhuma até `limit`. */
  function closest(point: FieldPoint, limit = Math.max(columns, rows)): number {
    const column = Math.max(0, Math.min(columns - 1, Math.floor(point.x / cell)));
    const row = Math.max(0, Math.min(rows - 1, Math.floor(point.y / cell)));
    let best = -1, shortest = Infinity;
    for (let ring = 0; ring <= limit; ring++) {
      // O que falta procurar está pelo menos a `ring - 1` células daqui.
      if (best >= 0 && shortest <= (ring - 1) * cell) break;
      for (let y = Math.max(0, row - ring); y <= Math.min(rows - 1, row + ring); y++) {
        const edge = Math.abs(y - row) === ring;
        for (let x = column - ring; x <= column + ring; x += edge || !ring ? 1 : ring * 2) {
          const index = y * columns + x;
          if (x < 0 || x >= columns || !usable(index)) continue;
          const spot = center(index), away = Math.hypot(spot.x - point.x, spot.y - point.y);
          if (away < shortest) { shortest = away; best = index; }
        }
      }
    }
    return best;
  }

  const clear = (a: FieldPoint, b: FieldPoint) => !obstacles.some(obstacle => crosses(a, b, obstacle, pad));
  const free = (point: FieldPoint) => within(point) && !insideObstacle(point, obstacles, pad) && closest(point, 1) >= 0;
  const nearest = (point: FieldPoint) => {
    if (free(point)) return point;
    const index = closest(point);
    return index < 0 ? point : center(index);
  };

  const aside = (point: FieldPoint) => {
    let { x, y } = point;
    for (let pass = 0; pass < 4; pass++) {
      const blocking = insideObstacle({ x, y }, obstacles, footing);
      if (!blocking) break;
      const dx = (x - blocking.x) / (blocking.rx + footing), dy = (y - blocking.y) / (blocking.ry + footing);
      const away = Math.hypot(dx, dy);
      // No centro exato não há lado: sai pela frente do objeto.
      const scale = away ? 1.001 / away : 0;
      x = blocking.x + (away ? (x - blocking.x) * scale : 0);
      y = blocking.y + (away ? (y - blocking.y) * scale : blocking.ry + footing + 0.01);
    }
    return { x, y };
  };

  /** A* entre células; vazio sem ligação. */
  function route(start: number, goal: number): FieldPoint[] {
    const cost = new Float64Array(area.length).fill(Infinity);
    const previous = new Int32Array(area.length).fill(-1);
    const goalColumn = goal % columns, goalRow = Math.floor(goal / columns);
    const left = (index: number) => {
      const dx = Math.abs(index % columns - goalColumn), dy = Math.abs(Math.floor(index / columns) - goalRow);
      return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
    };
    const queue = new MinQueue();
    cost[start] = 0;
    queue.push(start, left(start));
    for (let index = queue.pop(); index !== undefined && index !== goal; index = queue.pop()) {
      const here = index, spent = cost[here] as number;
      neighbours(here, (next, step) => {
        if (spent + step >= (cost[next] as number)) return;
        cost[next] = spent + step;
        previous[next] = here;
        queue.push(next, spent + step + left(next));
      });
    }
    if (cost[goal] === Infinity) return [];
    const points: FieldPoint[] = [];
    for (let index = goal; index >= 0; index = previous[index] as number) points.push(center(index));
    return points.reverse();
  }

  function path(from: FieldPoint, to: FieldPoint): FieldPoint[] {
    if (clear(from, to)) return [from, to];
    const start = closest(from), goal = closest(to);
    const cells = start < 0 || goal < 0 ? [] : route(start, goal);
    if (!cells.length) return [from, to];
    // Quem está encostado num obstáculo sai dele pela célula mais próxima; daí em diante, só trechos livres.
    const points = [...(free(from) ? [from] : [from, nearest(from)]), ...cells, ...(free(to) ? [to] : [nearest(to), to])];
    // Estica o caminho da grade: guarda só os cantos.
    const corners = [points[0] as FieldPoint];
    for (let i = 1; i < points.length - 1; i++) {
      if (!clear(corners.at(-1) as FieldPoint, points[i + 1] as FieldPoint)) corners.push(points[i] as FieldPoint);
    }
    corners.push(points.at(-1) as FieldPoint);
    return corners;
  }

  return { free, nearest, aside, clear, path };
}

/** Fila de prioridade mínima (heap binário). */
class MinQueue {
  private readonly items: { index: number; rank: number }[] = [];

  push(index: number, rank: number): void {
    const { items } = this;
    let at = items.push({ index, rank }) - 1;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if ((items[parent] as { rank: number }).rank <= rank) break;
      items[at] = items[parent] as { index: number; rank: number };
      at = parent;
    }
    items[at] = { index, rank };
  }

  pop(): number | undefined {
    const { items } = this;
    const top = items[0], last = items.pop();
    if (!top || !last) return undefined;
    if (!items.length) return top.index;
    let at = 0;
    for (;;) {
      let child = at * 2 + 1;
      if (child >= items.length) break;
      if (child + 1 < items.length && (items[child + 1] as { rank: number }).rank < (items[child] as { rank: number }).rank) child++;
      if ((items[child] as { rank: number }).rank >= last.rank) break;
      items[at] = items[child] as { index: number; rank: number };
      at = child;
    }
    items[at] = last;
    return top.index;
  }
}
