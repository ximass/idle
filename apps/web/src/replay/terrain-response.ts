import { battleHeight, battleWidth } from "./ambience";
import type { BattlefieldId } from "./sprites";

type Point = { x: number; y: number };
type Lamp = Point & { color: string; power: number };

// Um foco por setor, antes de escolher até três focos separados no chão. O limite
// independe da quantidade de lançamentos, acertos em área ou partículas do quadro.
export class LightBudget {
  private readonly sectors = new Map<number, Lamp>();

  clear() { this.sectors.clear(); }

  offer(point: Point, color: string, amount: number) {
    if (amount < 0.02) return;
    const power = Math.min(amount, 1);
    const x = point.x, y = point.y;
    const column = Math.min(7, Math.max(0, Math.floor(x / (battleWidth / 8))));
    const row = Math.min(3, Math.max(0, Math.floor(y / (battleHeight / 4))));
    const key = row * 8 + column;
    const current = this.sectors.get(key);
    const lamp = { x, y, color, power };
    if (!current || rankLamp(lamp, current) < 0) this.sectors.set(key, lamp);
  }

  sources(): Lamp[] {
    const result: Lamp[] = [];
    for (const lamp of [...this.sectors.values()].sort(rankLamp)) {
      if (result.some(other => Math.hypot(other.x - lamp.x, other.y - lamp.y) < 60)) continue;
      result.push(lamp);
      if (result.length === 3) break;
    }
    return result;
  }
}

function rankLamp(a: Lamp, b: Lamp): number {
  return b.power - a.power || a.x - b.x || a.y - b.y || (a.color < b.color ? -1 : a.color > b.color ? 1 : 0);
}

// A matéria do cenário vem da pintura e não do elemento da habilidade.
const ground = {
  fields: { color: 0xcbba71, kind: "grass", bend: 7 },
  "eldoria-outskirts": { color: 0x9cbb70, kind: "leaf", bend: 5 },
  "whispering-thicket": { color: 0x8ba452, kind: "leaf", bend: 7 },
  "fang-den": { color: 0x8c9993, kind: "grit", bend: 3 },
  "mist-hollow": { color: 0x95b3bb, kind: "mist", bend: 0 },
  "hollow-oak-clearing": { color: 0xd0a466, kind: "leaf", bend: 5 },
} as const satisfies Record<BattlefieldId, { color: number; kind: string; bend: number }>;

export function edgeResponse(field: BattlefieldId, force: number) {
  return Math.max(-1, Math.min(1, force)) * ground[field].bend;
}

export type GroundPulse = Point & { age: number; strength: number };
export const groundPulseMs = 370;

// O acerto mais forte, descontado pela idade, prevalece em cada metade da cena.
// Nada acumula entre quadros: seek, pausa e troca de localidade não deixam rastros.
export function preferPulse(current: GroundPulse | undefined, next: GroundPulse) {
  const score = (p: GroundPulse) => (1 - p.age / groundPulseMs) * p.strength;
  if (!current) return next;
  const diff = score(next) - score(current);
  if (diff !== 0) return diff > 0 ? next : current;
  return next.age < current.age || (next.age === current.age && (next.x < current.x ||
    (next.x === current.x && next.y < current.y))) ? next : current;
}

export function groundSpecks(field: BattlefieldId, pulse: GroundPulse, bounds = { width: battleWidth, height: battleHeight }) {
  const { x, y, age, strength } = pulse;
  const { kind, color } = ground[field];
  const specks: { x: number; y: number; w: number; h: number; alpha: number; color: number }[] = [];
  if (age < 0 || age >= groundPulseMs) return specks;
  const t = age / groundPulseMs;
  const n = strength >= 0.8 ? 6 : 3;
  for (let i = 0; i < n; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const rank = Math.floor(i / 2);
    const spread = (kind === "mist" ? 19 : kind === "grit" ? 12 : 15) + 5 * rank;
    const lift = kind === "mist" ? 4 * t : kind === "leaf" ? Math.sin(t * Math.PI * 0.85) * (5 + rank * 2)
      : (kind === "grass" ? 7 : 4) * 4 * t * (1 - t);
    const px = Math.round(x + side * (6 + rank * 3 + spread * t * strength));
    const py = Math.round(y - 1 + (i % 3) - lift);
    const w = kind === "mist" ? 4 + rank : kind === "grit" ? 2 : 3;
    if (px < 0 || px + w > bounds.width || py < 0 || py + 2 > bounds.height) continue;
    specks.push({ x: px, y: py, w, h: kind === "grit" || kind === "leaf" && rank % 2 ? 2 : 1,
      alpha: (kind === "mist" ? 0.38 : 0.8) * strength * Math.min(1, t * 12) * (1 - t), color });
  }
  return specks;
}
