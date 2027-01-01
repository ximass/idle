/**
 * Arrumação de um trecho de ondas em volta do herói: quem ataca fica junto, quem espera fica num anel externo.
 * A escolha de cada um depende só de quem surgiu antes e de instantes já confirmados, então não muda quando a
 * lista cresce ou quando o engajamento passa a ser conhecido. Só apresentação.
 */
import type { FieldMap, FieldPoint } from "./field-map";
import { groundOf } from "./ground";
import { clampToMap } from "./path";

/** Anel de espera, na vista oblíqua (profundidade comprimida). Os primeiros são os preferidos. */
export const ringOffsets: readonly FieldPoint[] = [
  { x: 104, y: -34 }, { x: -104, y: -34 }, { x: 92, y: 68 }, { x: -92, y: 68 }, { x: 56, y: -84 }, { x: -56, y: -84 },
  { x: 0, y: 98 }, { x: 0, y: -104 }, { x: 146, y: 22 }, { x: -146, y: 22 },
];
/** Vagas de ataque: a primeira de cada lado fica na linha do herói, sem nada na frente. */
export const attackOffsets: readonly FieldPoint[] = [
  { x: 54, y: 2 }, { x: -54, y: 2 }, { x: 46, y: 36 }, { x: -46, y: -34 }, { x: -46, y: 36 }, { x: 46, y: -34 },
];
const preferredRing = 6;
const ringScales = [1, 1.3, 0.82, 0.66] as const;
/** Distância mínima entre quem espera e entre quem espera e o herói, quando a faixa visível é apertada. */
const crowdGap = 52;

/**
 * Faixa em que os pés de quem espera ou ataca ficam à vista, fora do HUD: em telas estreitas, o anel padrão não
 * cabe nela. Coordenadas do mapa.
 */
export interface RingBounds { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

export interface RingEnemy {
  readonly id: string;
  /** Ponto de entrada, que indica de que lado ele vem. */
  readonly from: FieldPoint;
  readonly spawnAtMs: number;
  /** `Infinity`: ainda esperando. */
  readonly engageAtMs: number;
  /** `Infinity`: de pé. */
  readonly downAtMs: number;
  /** Alcance relativo (chefes e atacantes à distância ficam mais longe). */
  readonly reach: number;
  /** Onde está quem ele ataca, quando não é o centro do anel (trio). */
  readonly origin?: FieldPoint | undefined;
}

/** Vagas próprias: o trio espera e ataca só do lado de onde os inimigos vêm. */
export interface RingShape { readonly ring: readonly FieldPoint[]; readonly attack: readonly FieldPoint[] }

export interface RingPlace {
  readonly wait: FieldPoint;
  /** Vaga de ataque; só existe depois que o engajamento é conhecido. */
  readonly slot: FieldPoint;
  /** Deslocamento da vaga em relação a quem é atacado, para acompanhar uma troca de alvo. */
  readonly offset: FieldPoint;
}

const distance = (a: FieldPoint, b: FieldPoint) => Math.hypot(a.x - b.x, a.y - b.y);

function free(point: FieldPoint, map: FieldMap, bounds?: RingBounds): boolean {
  const clamped = clampToMap(point, map);
  return clamped.x === point.x && clamped.y === point.y && groundOf(map.obstacles, map).free(point)
    && (!bounds || point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom);
}

/** Ponto da faixa visível mais afastado do herói e de quem já tem lugar; o mais próximo do herói entre os bons. */
function openSpot(bounds: RingBounds, anchor: FieldPoint, taken: readonly FieldPoint[], map: FieldMap): FieldPoint {
  const ground = groundOf(map.obstacles, map);
  let best: { point: FieldPoint; score: number } | undefined;
  for (let row = 0; row <= 8; row++) {
    for (let column = 0; column <= 12; column++) {
      const point = clampToMap({ x: bounds.left + (bounds.right - bounds.left) * column / 12,
        y: bounds.top + (bounds.bottom - bounds.top) * row / 8 }, map);
      if (!ground.free(point)) continue;
      const room = Math.min(distance(point, anchor), ...taken.map(other => distance(point, other)));
      const score = Math.min(room, crowdGap) * 1000 - distance(point, anchor);
      if (!best || score > best.score) best = { point, score };
    }
  }
  return best?.point ?? anchor;
}

export function arrangeRing(anchor: FieldPoint, enemies: readonly RingEnemy[], map: FieldMap,
  bounds?: RingBounds, shape?: RingShape): ReadonlyMap<string, RingPlace> {
  const ringOffsetsUsed = shape?.ring ?? ringOffsets, attackOffsetsUsed = shape?.attack ?? attackOffsets;
  const preferred = shape ? shape.ring.length : preferredRing;
  const at = (offset: FieldPoint, scale: number, origin = anchor) => ({ x: origin.x + offset.x * scale, y: origin.y + offset.y * scale });
  const bySpawn = [...enemies].sort((a, b) => a.spawnAtMs - b.spawnAtMs);
  // Na faixa apertada, as duas vagas de ataque da linha do herói também contam como ocupadas.
  const front = bounds && !shape ? [at(attackOffsets[0] as FieldPoint, 1), at(attackOffsets[1] as FieldPoint, 1)] : [];
  const waits = new Map<string, { spot: number; point: FieldPoint; until: number }>();
  for (const enemy of bySpawn) {
    // Quem já atacou ou caiu antes deste surgir liberou o lugar no anel.
    const held = [...waits.values()].filter(({ until }) => until > enemy.spawnAtMs);
    const taken = new Set(held.map(({ spot }) => spot));
    const crowd = (side: number) => held.filter(({ point }) => Math.sign(point.x - anchor.x) === side).length;
    // Espalha pelos dois lados; no empate, o lado de onde o inimigo vem.
    const order = (indexes: number[]) => indexes.sort((a, b) => {
      const first = ringOffsetsUsed[a] as FieldPoint, second = ringOffsetsUsed[b] as FieldPoint;
      return crowd(Math.sign(first.x)) - crowd(Math.sign(second.x))
        || distance(at(first, 1), enemy.from) - distance(at(second, 1), enemy.from) || a - b;
    });
    const indexes = ringOffsetsUsed.map((_, index) => index).filter(index => !taken.has(index));
    const candidates = [...order(indexes.filter(index => index < preferred)), ...order(indexes.filter(index => index >= preferred))];
    let choice: { spot: number; point: FieldPoint } | undefined;
    for (const scale of ringScales) {
      const place = (index: number) => at(ringOffsetsUsed[index] as FieldPoint, scale * Math.max(1, enemy.reach));
      // Na faixa apertada as vagas se aproximam: conferir também o espaço para quem já está lá.
      const spot = candidates.find(index => free(place(index), map, bounds)
        && (!bounds || held.every(other => distance(other.point, place(index)) >= crowdGap)
          && front.every(slot => distance(slot, place(index)) >= crowdGap - 6)));
      if (spot !== undefined) {
        choice = { spot, point: place(spot) };
        break;
      }
    }
    choice ??= { spot: ringOffsetsUsed.length + waits.size,
      point: bounds ? openSpot(bounds, anchor, [...held.map(({ point }) => point), ...front], map)
        : groundOf(map.obstacles, map).nearest(clampToMap(at(ringOffsetsUsed[waits.size % ringOffsetsUsed.length] as FieldPoint, 1.15), map)) };
    waits.set(enemy.id, { ...choice, until: Math.min(enemy.engageAtMs, enemy.downAtMs) });
  }

  const places = new Map<string, RingPlace>();
  const attacking: { slot: number; until: number }[] = [];
  for (const enemy of [...bySpawn].sort((a, b) => a.engageAtMs === b.engageAtMs ? 0 : a.engageAtMs < b.engageAtMs ? -1 : 1)) {
    const wait = (waits.get(enemy.id) as { point: FieldPoint }).point;
    const origin = enemy.origin ?? anchor;
    if (!Number.isFinite(enemy.engageAtMs)) {
      places.set(enemy.id, { wait, slot: wait, offset: attackOffsetsUsed[0] as FieldPoint });
      continue;
    }
    const occupied = new Set(attacking.filter(({ until }) => until > enemy.engageAtMs).map(({ slot }) => slot));
    const open = attackOffsetsUsed.map((_, index) => index).filter(index => !occupied.has(index));
    // Do mesmo lado em que esperava, para o passo não atravessar o herói; de preferência na linha dele.
    const side = shape ? 1 : Math.sign(wait.x - anchor.x) || Math.sign(enemy.from.x - anchor.x) || 1;
    open.sort((a, b) => {
      const first = attackOffsetsUsed[a] as FieldPoint, second = attackOffsetsUsed[b] as FieldPoint;
      return Number(Math.sign(second.x) === side) - Number(Math.sign(first.x) === side) || a - b;
    });
    const spot = (i: number) => at(attackOffsetsUsed[i] as FieldPoint, enemy.reach, origin);
    const index = open.find(i => free(spot(i), map, bounds)) ?? open.find(i => free(spot(i), map)) ?? open[0] ?? 0;
    if (enemy.downAtMs > enemy.engageAtMs) attacking.push({ slot: index, until: enemy.downAtMs });
    let slot = clampToMap(spot(index), map);
    if (bounds) slot = { x: Math.max(bounds.left, Math.min(bounds.right, slot.x)), y: Math.max(bounds.top, Math.min(bounds.bottom, slot.y)) };
    // Sem vaga livre, o chão vale mais que a faixa do HUD: ninguém luta em cima de um obstáculo.
    slot = groundOf(map.obstacles, map).nearest(slot);
    places.set(enemy.id, { wait, slot, offset: { x: slot.x - origin.x, y: slot.y - origin.y } });
  }
  return places;
}
