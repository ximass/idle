import type { ReplayCombatant } from "@medieval-rpg/contracts";
import { entranceMs } from "./timeline";
import { strideLength } from "./walk-pose";

export type Point = { x: number; y: number };
export type Stance = "combat" | "searching" | "recovering" | "waiting";

export interface Formation extends Point {
  readonly direction: 1 | -1;
  readonly lane: number;
  readonly ranged: boolean;
}

export function formationFor(fighter: ReplayCombatant, sideIndex: number): Formation {
  const direction = fighter.side === "player" ? 1 : -1;
  const ranged = fighter.classId === "mage" || fighter.classId === "archer";
  const lane = fighter.position === undefined ? sideIndex : fighter.position === "front" ? 0 : fighter.position === "middle" ? 1 : 2;
  const distance = fighter.position === undefined ? (ranged ? 74 : 38) : 31 + lane * 49;
  return { x: 256 - direction * distance, y: 178 + (lane === 1 ? 29 : lane === 2 ? -27 : 0), direction, lane, ranged };
}

export interface ActorMotion extends Point {
  facing: number;
  angle: number;
  stride: number;
  walkDistance: number | null;
}

const blend = (from: number, to: number, progress: number) => from + (to - from) * progress;
const ease = (progress: number) => {
  const t = Math.max(0, Math.min(1, progress));
  return t * t * (3 - 2 * t);
};

export function motionAt(home: Formation, stance: Stance, atMs: number, ambientMs: number, entry?: Point, approachMs = entranceMs): ActorMotion {
  const { x, y, direction, lane } = home;
  if (stance !== "combat") {
    const walking = stance === "searching";
    const trail = ambientMs / 1_180;
    const targetX = x + 34 + (walking ? Math.sin(trail) * 56 : 0);
    const targetY = y + (walking ? Math.cos(trail) * 12 : 0);
    const blendIn = ease(ambientMs / 490);
    const trailPhase = trail + Math.PI / 2;
    const travel = 56 * (2 * Math.floor(trailPhase / Math.PI) - Math.cos(trailPhase % Math.PI));
    const entryDistance = entry ? Math.hypot(x + 34 - entry.x, y + (walking ? 12 : 0) - entry.y) : 0;
    const distance = walking ? Math.max(0, travel) + entryDistance * blendIn
      : entryDistance > 2 && blendIn < 1 ? entryDistance * blendIn : null;
    return {
      x: blend(entry?.x ?? targetX, targetX, blendIn),
      y: blend(entry?.y ?? targetY, targetY, blendIn),
      facing: walking && Math.cos(trail) < 0 ? -1 : 1,
      angle: 0,
      stride: strideAt(distance),
      walkDistance: distance,
    };
  }
  const arrival = ease(1 + atMs / approachMs);
  const start = entry ?? { x: Math.min(474, Math.max(38, x - direction * (approachMs < entranceMs ? 48 : 92))),
    y: y + direction * (16 + lane * 3) };
  const length = Math.hypot(x - start.x, y - start.y);
  const distance = arrival < 1 && length > 2 ? arrival * length : null;
  return {
    x: blend(start.x, x, arrival),
    y: blend(start.y, y, arrival),
    facing: distance === null || Math.abs(x - start.x) < 2 ? direction : Math.sign(x - start.x),
    angle: 0,
    stride: strideAt(distance),
    walkDistance: distance,
  };
}

const strideAt = (distance: number | null) => distance === null ? 0 : Math.sin(distance / strideLength * Math.PI * 2);

export const attackLeadMs = 420;
export const attackRecoveryMs = 440;

export function attackMotion(source: ActorMotion, target: Point, age: number, ranged: boolean, reach = 25): ActorMotion {
  const facing = target.x >= source.x ? 1 : -1;
  const windup = ease((age + attackLeadMs) / 150);
  const drawBack = 28 * windup * (1 - windup);
  const contact = age < 0 ? ease((age + 300) / 300) : 1 - ease(age / attackRecoveryMs);
  const distance = Math.abs(target.x - source.x);
  const advance = ranged ? 7 : Math.min(91, Math.max(0, distance - reach));
  const stepLength = Math.hypot(advance, target.y + 4 - source.y);
  if (age <= -attackLeadMs || age >= attackRecoveryMs) return source;
  const walk = source.walkDistance ?? (!ranged && stepLength > 14 && contact > 0
    ? stepLength * (age < 0 ? contact : 2 - contact) : null);
  return {
    x: source.x + facing * (advance * contact - drawBack),
    y: ranged ? source.y : blend(source.y, target.y + 4, contact) - Math.sin(contact * Math.PI) * 5,
    facing,
    angle: source.angle + facing * (contact * (ranged ? -9 : 16) - drawBack),
    stride: strideAt(walk),
    walkDistance: walk,
  };
}

export interface BattleBounds extends Point {
  width: number;
  height: number;
}

/** Começa sobre o alvo e procura a posição livre mais próxima, dentro do campo. */
export function placeBattleLabel(anchor: Point, width: number, height: number, occupied: readonly BattleBounds[]): BattleBounds | undefined {
  const center = Math.max(0, Math.min(512 - width, Math.round(anchor.x - width / 2)));
  const top = Math.max(0, Math.round(anchor.y - height));
  for (const shift of [0, -width - 4, width + 4]) {
    const x = Math.max(0, Math.min(512 - width, center + shift));
    for (let y = top; y >= 0; y = Math.max(0, y - height - 2)) {
      if (occupied.every((box) => x + width + 2 <= box.x || x >= box.x + box.width + 2
        || y + height + 2 <= box.y || y >= box.y + box.height + 2)) return { x, y, width, height };
      if (y === 0) break;
    }
  }
  return undefined;
}
